import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Notification } from '../entities';

export interface CreateNotification {
  userId: string;
  type: string;
  title: string;
  body: string;
  link?: string;
}

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(Notification) private readonly repo: Repository<Notification>,
  ) {}

  async create(data: CreateNotification) {
    return this.repo.save(this.repo.create({
      ...data,
      link: data.link ?? null,
      isRead: false,
    }));
  }

  async createMany(items: CreateNotification[]) {
    if (!items.length) return [];
    return this.repo.save(items.map((item) => this.repo.create({
      ...item,
      link: item.link ?? null,
      isRead: false,
    })));
  }

  list(userId: string) {
    return this.repo.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      take: 50,
    });
  }

  async unreadCount(userId: string) {
    return this.repo.count({ where: { userId, isRead: false } });
  }

  async markRead(userId: string, id: string) {
    await this.repo.update({ id, userId }, { isRead: true });
    return this.summary(userId);
  }

  async markAllRead(userId: string) {
    await this.repo.update({ userId, isRead: false }, { isRead: true });
    return this.summary(userId);
  }

  async summary(userId: string) {
    const items = await this.list(userId);
    return { unread: items.filter((item) => !item.isRead).length, items };
  }
}
