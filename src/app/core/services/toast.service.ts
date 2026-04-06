import { Injectable, signal } from '@angular/core';
import { ToastMessage } from '../models/memory.models';

@Injectable({
  providedIn: 'root',
})
export class ToastService {
  readonly messages = signal<ToastMessage[]>([]);

  push(message: Omit<ToastMessage, 'id'>, timeout = 4200): void {
    const entry: ToastMessage = {
      ...message,
      id: crypto.randomUUID(),
    };

    this.messages.update((messages) => [...messages, entry]);

    window.setTimeout(() => {
      this.dismiss(entry.id);
    }, timeout);
  }

  success(title: string, description?: string): void {
    this.push({ title, description, tone: 'success' });
  }

  error(title: string, description?: string): void {
    this.push({ title, description, tone: 'error' }, 5200);
  }

  info(title: string, description?: string): void {
    this.push({ title, description, tone: 'neutral' });
  }

  dismiss(id: string): void {
    this.messages.update((messages) => messages.filter((message) => message.id !== id));
  }
}
