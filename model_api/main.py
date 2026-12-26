"""Layanan deteksi kompos untuk EcoHome.

POST /predict  (multipart, field "file")  ->  {"kompos": bool, "score": float, "threshold": float}
GET  /health

Model: MobileNetV2 (model_gambarkompos.keras). Input 224x224 RGB piksel 0..255 APA ADANYA;
normalisasi (x/127.5 - 1) sudah ada di dalam model. Output: peluang kelas "1_DITERIMA" (kompos).
"""
import io
import os

import numpy as np
import tensorflow as tf
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, ImageOps, UnidentifiedImageError

BASE = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.environ.get("MODEL_PATH", os.path.join(BASE, "model_gambarkompos.keras"))
THRESHOLD = float(os.environ.get("THRESHOLD", "0.5"))
MAX_BYTES = int(os.environ.get("MAX_UPLOAD_MB", "8")) * 1024 * 1024
SIZE = 224

model = tf.keras.models.load_model(MODEL_PATH)

app = FastAPI(title="EcoHome Model API")
# Flutter web (Chrome) memanggil dari alamat berbeda, jadi CORS dibuka. Persempit untuk produksi.
_origins = [o.strip() for o in os.environ.get("CORS_ORIGINS", "*").split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=_origins, allow_methods=["*"], allow_headers=["*"])


@app.get("/health")
def health():
    return {"ok": True, "threshold": THRESHOLD}


@app.post("/predict")
async def predict(file: UploadFile = File(...)):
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
    return {"kompos": score >= THRESHOLD, "score": round(score, 4), "threshold": THRESHOLD}
