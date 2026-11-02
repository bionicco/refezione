import { Router } from "@angular/router";
import { App } from "@capacitor/app";
import { Platform } from "@ionic/angular";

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
  ) {
    void this.platform.ready().then(async () => {
      await this.settings.ready;
      await this.notifications.initialize();
      if (Capacitor.getPlatform() === 'android') {
        await App.addListener('resume', () => { void this.notifications.retry(); });
      }
    });
    this.platform.backButton.subscribeWithPriority(-1, () => {
      if (!this.router.getCurrentNavigation()?.previousNavigation) {
        App.exitApp();
      }
    });
  }
}
