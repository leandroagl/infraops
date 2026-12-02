import { Component, EventEmitter, Input, Output } from '@angular/core';
import type { ClientOfflineAlert } from '../../../../core/models/alerts.models';

@Component({
  selector: 'app-alert-drawer',
  templateUrl: './alert-drawer.component.html',
  styleUrl: './alert-drawer.component.scss',
})
export class AlertDrawerComponent {
  @Input() client!: ClientOfflineAlert;
  @Output() drawerClosed = new EventEmitter<void>();

  displayedColumns = ['siteName', 'deviceName', 'deviceModel', 'severity'];
}
