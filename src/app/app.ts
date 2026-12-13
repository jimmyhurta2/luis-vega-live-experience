import { ChangeDetectionStrategy, Component, HostListener, inject } from '@angular/core';
import { VenueCanvasComponent } from './components/venue-canvas/venue-canvas.component';
import { HudComponent } from './components/hud/hud.component';
import { CheckoutModalComponent } from './components/checkout-modal/checkout-modal.component';
import { AdminPanelComponent } from './components/admin-panel/admin-panel.component';
import { CONCERT_CONFIG } from './config/concert.config';
import { TicketingStateService } from './state/ticketing-state.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [VenueCanvasComponent, HudComponent, CheckoutModalComponent, AdminPanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  readonly state = inject(TicketingStateService);
  readonly config = CONCERT_CONFIG;

  @HostListener('window:keydown.escape')
  onEscapeKey(): void {
    if (this.state.isHudHidden()) {
      this.state.showHud();
      return;
    }
    if (this.state.isAdminOpen()) {
      this.state.closeAdmin();
      return;
    }
    if (!this.state.isCheckoutOpen() && this.state.cameraMode() !== 'overview') {
      this.state.exitToOverview();
    }
  }
}
