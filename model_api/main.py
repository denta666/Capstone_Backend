"""Layanan deteksi kompos untuk EcoHome.

POST /predict  (multipart, field "file")  ->  compost decision, score, and thresholds
GET  /health

Model: MobileNetV2 (model_gambarkompos.keras). Input 224x224 RGB piksel 0..255 APA ADANYA;
normalisasi (x/127.5 - 1) sudah ada di dalam model. Output: peluang kelas "1_DITERIMA" (kompos).
"""
import io
import json
import os
import tempfile
import zipfile

import numpy as np
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, ImageOps, UnidentifiedImageError
from pydantic import BaseModel
import joblib
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from image_decision import classify_compost_score

BASE = os.path.dirname(os.path.abspath(__file__))
EXTERNAL_DIR = os.path.join(BASE, "external_models")
_downloaded_image_model = os.path.join(EXTERNAL_DIR, "model_gambarkompos.keras")
MODEL_PATH = os.environ.get(
    "MODEL_PATH",
    _downloaded_image_model if os.path.exists(_downloaded_image_model) else os.path.join(BASE, "model_gambarkompos.keras"),
)
THRESHOLD = float(os.environ.get("THRESHOLD", "0.5"))
REVIEW_MARGIN = float(os.environ.get("REVIEW_MARGIN", "0.05"))
if not 0 <= THRESHOLD <= 1 or not 0 <= REVIEW_MARGIN <= min(THRESHOLD, 1 - THRESHOLD):
    raise ValueError("THRESHOLD/REVIEW_MARGIN di luar rentang yang valid")
MAX_BYTES = int(os.environ.get("MAX_UPLOAD_MB", "8")) * 1024 * 1024
SIZE = 224

tf = None
model = None


def load_keras_model_compat(path: str):
    with zipfile.ZipFile(path, "r") as source:
        with tempfile.NamedTemporaryFile(suffix=".keras", delete=False) as target:
            compatible_path = target.name
        try:
            with zipfile.ZipFile(compatible_path, "w", zipfile.ZIP_DEFLATED) as output:
                for item in source.infolist():
                    data = source.read(item.filename)
                    if item.filename == "config.json":
                        config = json.loads(data)

                        def clean_legacy_config(value):
                            if isinstance(value, dict):
                                layer_config = value.get("config")
                                if value.get("class_name") == "GlorotUniform" and isinstance(layer_config, dict):
                                    layer_config.pop("input_axes", None)
                                    layer_config.pop("output_axes", None)
                                if value.get("class_name") == "BatchNormalization" and isinstance(layer_config, dict):
                                    if layer_config.get("renorm") is False:
                                        layer_config.pop("renorm", None)
                                        layer_config.pop("renorm_clipping", None)
                                        layer_config.pop("renorm_momentum", None)
                                for child in value.values():
                                    clean_legacy_config(child)
                            elif isinstance(value, list):
                                for child in value:
                                    clean_legacy_config(child)

                        clean_legacy_config(config)
                        data = json.dumps(config).encode("utf-8")
                    output.writestr(item, data)
            return tf.keras.models.load_model(compatible_path, compile=False)
        finally:
            if os.path.exists(compatible_path):
                os.remove(compatible_path)


try:
    import tensorflow as tf
    model = load_keras_model_compat(MODEL_PATH)
except Exception as exc:
    print(f"Model gambar kompos tidak tersedia: {exc}")

SVM_DIR = os.path.join(EXTERNAL_DIR, "prediction_svm")
RAG_DIR = os.path.join(EXTERNAL_DIR, "chatbot_rag")

svm_model = None
svm_scaler = None
svm_features = None
try:
    svm_model = joblib.load(os.path.join(SVM_DIR, "model_svm_linear.pkl"))
    svm_scaler = joblib.load(os.path.join(SVM_DIR, "scaler_svm.pkl"))
    svm_features = joblib.load(os.path.join(SVM_DIR, "kolom_fitur_svm.pkl"))
except Exception as exc:
    print(f"Prediksi SVM tidak tersedia: {exc}")

rag_chunks = []
rag_vectorizer = None
rag_matrix = None
try:
    with open(os.path.join(RAG_DIR, "ecohome_chunks.json"), "r", encoding="utf-8") as f:
        rag_chunks = json.load(f)
    corpus = [
        f"{item.get('kategori', '')} {item.get('judul', '')} {item.get('konten', '')}"
        for item in rag_chunks
    ]
    rag_vectorizer = TfidfVectorizer(analyzer="word", ngram_range=(1, 2), min_df=1)
    rag_matrix = rag_vectorizer.fit_transform(corpus)
except Exception as exc:
    print(f"RAG EcoHome tidak tersedia: {exc}")


class ProductionPrediction(BaseModel):
    features: dict


class AgentChat(BaseModel):
    message: str
    role: str = "pembeli"


def classify_intent(message: str) -> str:
    text = message.lower()
    if any(word in text for word in ["jual", "harga", "pasar", "marketplace", "produk"]):
        return "marketplace"
    if any(word in text for word in ["bau", "lalat", "belatung", "kering", "basah", "lelembapan"]):
        return "production_problem"
    if any(word in text for word in ["matang", "siap", "panen", "warna", "tekstur"]):
        return "compost_maturity"
    if any(word in text for word in ["bahan", "membuat", "cara", "mulai", "kompos"]):
        return "production_guide"
    return "general"


def rag_search(query: str, role: str, limit: int = 3) -> list:
    if rag_vectorizer is None or rag_matrix is None:
        return []
    query_vector = rag_vectorizer.transform([query])
    scores = cosine_similarity(query_vector, rag_matrix).ravel()
    ranked = scores.argsort()[::-1]
    results = []
    for index in ranked:
        if float(scores[index]) < 0.025:
            break
        item = rag_chunks[index]
        item_role = str(item.get("role", ""))
        if item_role not in ("", "umum", role) and role not in ("", "umum"):
            continue
        results.append({
            "score": round(float(scores[index]), 4),
            "judul": item.get("judul"),
            "kategori": item.get("kategori"),
            "sumber": item.get("sumber"),
            "konten": str(item.get("konten", ""))[:1200],
        })
        if len(results) >= limit:
            break
    return results

app = FastAPI(title="EcoHome Model API")
# Flutter web (Chrome) memanggil dari alamat berbeda, jadi CORS dibuka. Persempit untuk produksi.
_origins = [o.strip() for o in os.environ.get("CORS_ORIGINS", "*").split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=_origins, allow_methods=["*"], allow_headers=["*"])


@app.get("/health")
def health():
    return {
        "ok": True,
        "threshold": THRESHOLD,
        "review_margin": REVIEW_MARGIN,
        "svm_ready": svm_model is not None and svm_scaler is not None,
        "rag_ready": rag_vectorizer is not None,
        "image_model_ready": model is not None,
    }


@app.post("/predict-production")
def predict_production(payload: ProductionPrediction):
    if svm_model is None or svm_scaler is None or svm_features is None:
        raise HTTPException(503, "Model prediksi produksi belum tersedia")

    missing = [name for name in svm_features if name not in payload.features]
    if missing:
        raise HTTPException(400, f"Fitur wajib belum lengkap: {', '.join(missing)}")

    try:
        row = [[float(payload.features[name]) for name in svm_features]]
        scaled = svm_scaler.transform(row)
        prediction = svm_model.predict(scaled)[0]
        confidence = None
        if hasattr(svm_model, "decision_function"):
            decision_value = np.asarray(svm_model.decision_function(scaled)).reshape(-1)[0]
            decision = float(decision_value)
            confidence = round(abs(decision), 4)
        label = str(prediction)
        return {
            "prediction": label,
            "confidence": confidence,
            "features_used": len(svm_features),
        }
    except (TypeError, ValueError, OverflowError) as exc:
        raise HTTPException(400, f"Nilai fitur tidak valid: {exc}")


@app.get("/predict-production/schema")
def predict_production_schema():
    if svm_model is None or svm_features is None:
        raise HTTPException(503, "Model prediksi produksi belum tersedia")
    features = [str(name) for name in svm_features]
    groups = [
        ("kelembapan_uji_genggam", "Kelembapan (uji genggam)"),
        ("warna", "Warna"),
        ("bau", "Bau"),
        ("tekstur", "Tekstur"),
        ("bahan_awal_terlihat", "Bahan awal terlihat"),
        ("kondisi_lendir", "Kondisi lendir"),
    ]
    categorical_fields = []
    for key, label in groups:
        prefix = f"{key}_"
        options = [
            {"feature": feature, "label": feature[len(prefix):]}
            for feature in features
            if feature.startswith(prefix)
        ]
        if options:
            categorical_fields.append({"key": key, "label": label, "options": options})
    classes = getattr(svm_model, "classes_", [])
    return {
        "features": features,
        "categorical_fields": categorical_fields,
        "day_feature": "hari_ke" if "hari_ke" in features else None,
        "classes": [str(label) for label in classes],
    }


@app.post("/agent/chat")
def agent_chat(payload: AgentChat):
    message = payload.message.strip()
    if not message:
        raise HTTPException(400, "Pesan tidak boleh kosong")

    intent = classify_intent(message)
    sources = rag_search(message, payload.role)

    actions = []
    tools = []
    if intent == "production_guide":
        actions.append({"type": "open", "target": "guide", "label": "Lihat panduan kompos"})
        tools.append({"name": "searchKnowledge", "status": "executed", "used_sources": len(sources)})
    elif intent == "marketplace":
        actions.append({"type": "open", "target": "marketplace", "label": "Buka marketplace"})
        tools.append({"name": "openTool", "status": "recommended", "target": "marketplace"})
    elif intent == "production_problem":
        actions.append({"type": "open", "target": "guide_step", "label": "Lihat langkah pemantauan"})
        tools.append({"name": "searchKnowledge", "status": "executed", "used_sources": len(sources)})
    else:
        tools.append({"name": "searchKnowledge", "status": "executed", "used_sources": len(sources)})

    if sources:
        first = sources[0]
        answer = (
            f"Berdasarkan materi \"{first['judul']}\" dari sumber {first['sumber']}, "
            f"informasi yang relevan adalah: {first['konten'][:700]}..."
        )
    else:
        answer = (
            "Aku belum menemukan informasi yang cukup sesuai pertanyaanmu "
            "di basis pengetahuan EcoHome. Coba tambah kata kunci seperti bahan, bau, "
            "kelembapan, kematangan, atau cara menjual kompos."
        )

    return {
        "intent": intent,
        "answer": answer,
        "sources": sources,
        "actions": actions,
        "tools": tools,
        "agent": "ecohome-rag-v1",
    }


@app.post("/predict")
async def predict(file: UploadFile = File(...)):
    if tf is None or model is None:
        raise HTTPException(503, "Model gambar kompos belum tersedia")
    raw = await file.read()
    if not raw:
        raise HTTPException(400, "File kosong")
    if len(raw) > MAX_BYTES:
        raise HTTPException(413, "Foto terlalu besar")
    try:
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB")
    except (UnidentifiedImageError, OSError):
        raise HTTPException(400, "Berkas bukan gambar yang valid")

    # tf.image.resize (bilinear) = cara yang sama dengan image_dataset_from_directory saat pelatihan
    x = tf.image.resize(np.asarray(img, dtype="float32"), (SIZE, SIZE), method="bilinear")
    score = float(model(tf.expand_dims(x, 0), training=False).numpy()[0][0])
    decision = classify_compost_score(score, THRESHOLD, REVIEW_MARGIN)
    return {
        "decision": decision,
        "kompos": decision == "kompos",
        "score": round(score, 4),
        "threshold": THRESHOLD,
        "review_margin": REVIEW_MARGIN,
    }
