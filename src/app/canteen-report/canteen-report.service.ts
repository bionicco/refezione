import { Injectable } from '@angular/core';
import { ModalController, ToastController } from '@ionic/angular';
import { format } from 'date-fns';
import { RemoteCanteen } from '../models/canteen';
import { CanteenReportModalComponent } from './canteen-report-modal.component';

@Injectable({ providedIn: 'root' })
export class CanteenReportService {
  private open = false;

  constructor(private modalController: ModalController, private toastController: ToastController) {}

  async show(canteen: RemoteCanteen, date?: Date, food?: string) {
    if (this.open) return;
    this.open = true;
    let sending = false;

    try {
      const modal = await this.modalController.create({
        component: CanteenReportModalComponent,
        componentProps: {
          canteenId: canteen.id,
          title: date ? `${canteen.name}-${format(date, 'dd/MM/yyyy')}` : canteen.name,
          menuDate: date ? format(date, 'yyyy-MM-dd') : undefined,
          food,
          setSending: (value: boolean) => { sending = value; }
        },
        htmlAttributes: { 'aria-labelledby': 'canteen-report-title' },
        canDismiss: async (_data, role) => !sending || role === 'sent'
      });
      await modal.present();
      const { role } = await modal.onDidDismiss();
      if (role === 'sent') {
        const toast = await this.toastController.create({ message: 'Segnalazione inviata', duration: 3000 });
        await toast.present();
      }
    } finally {
      this.open = false;
    }
  }
}
