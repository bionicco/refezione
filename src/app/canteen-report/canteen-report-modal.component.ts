import { HttpClient } from '@angular/common/http';
import { Component, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonicModule, ModalController } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import { reportsUrl } from './reports-url';

function newRequestId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();

  // Older WebViews may expose getRandomValues without randomUUID.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

@Component({
  selector: 'app-canteen-report-modal',
  imports: [FormsModule, IonicModule],
  templateUrl: './canteen-report-modal.component.html'
})
export class CanteenReportModalComponent {
  @Input({ required: true }) canteenId!: number;
  @Input({ required: true }) title = '';
  @Input() menuDate?: string;
  @Input() food?: string;
  @Input({ required: true }) setSending!: (sending: boolean) => void;

  message = '';
  signature = '';
  sending = false;
  error = '';

  private lastAttempt?: { payload: string; requestId: string };

  constructor(private http: HttpClient, private modalController: ModalController) {}

  get valid(): boolean {
    return !!this.title.trim() && this.title.length <= 160 &&
      !!this.message.trim() && this.message.length <= 4000 &&
      this.signature.length <= 160;
  }

  cancel() {
    return this.modalController.dismiss(undefined, 'cancel');
  }

  async submit() {
    if (this.sending || !this.valid) return;

    this.sending = true;
    this.setSending(true);
    this.error = '';
    try {
      const signature = this.signature.trim();
      const food = this.food?.trim().slice(0, 500);
      const report = {
        canteenId: this.canteenId,
        title: this.title.trim(),
        message: this.message.trim(),
        ...(signature && { signature }),
        ...(this.menuDate && { menuDate: this.menuDate }),
        ...(food && { food })
      };
      const payload = JSON.stringify(report);
      if (this.lastAttempt?.payload !== payload) {
        this.lastAttempt = { payload, requestId: newRequestId() };
      }

      const response = await firstValueFrom(this.http.post<{ status: string }>(reportsUrl, {
        ...report,
        requestId: this.lastAttempt.requestId
      }, { timeout: 20000 }));
      if (response?.status !== 'accepted') throw new Error('Report not accepted');
      await this.modalController.dismiss(undefined, 'sent');
    } catch {
      this.error = 'Impossibile inviare la segnalazione. Riprova.';
    } finally {
      this.sending = false;
      this.setSending(false);
    }
  }
}
