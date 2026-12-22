import { Router } from "@angular/router";
import { App } from "@capacitor/app";
import { AlertController, Platform } from "@ionic/angular";

import { Component } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { SettingsService } from './services/settings.service';
import { NotificationsService } from './services/notifications.service';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  styleUrls: ['app.component.scss'],
  standalone: false
})
export class AppComponent {
  constructor(
    private platform: Platform,
    private router: Router,
    private settings: SettingsService,
    private notifications: NotificationsService,
    private alerts: AlertController,
  ) {
    void this.platform.ready().then(async () => {
      await this.settings.ready;
      try { await this.notifications.initialize(); } catch { /* Notification setup must not block app discovery. */ }
      if (Capacitor.getPlatform() === 'android') {
        void App.addListener('resume', () => { void this.notifications.retry(); }).catch(() => undefined);
      }
      void this.showReportsDiscovery().catch(() => undefined);
    });
    this.platform.backButton.subscribeWithPriority(-1, () => {
      if (!this.router.getCurrentNavigation()?.previousNavigation) {
        App.exitApp();
      }
    });
  }

  private async showReportsDiscovery() {
    if (await this.settings.hasSeenReportsDiscovery()) return;
    const alert = await this.alerts.create({
      header: 'Segnalazioni',
      message: 'Puoi inviare una segnalazione toccando un piatto nel Menu del giorno, oppure aprendo configurazione o dettaglio della mensa e premendo “Fai una segnalazione”.',
      backdropDismiss: false,
      buttons: [{ text: 'Ho capito', handler: () => this.settings.markReportsDiscoverySeen().catch(() => undefined) }],
    });
    await alert.present();
  }
}
