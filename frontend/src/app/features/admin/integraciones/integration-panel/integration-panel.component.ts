import { Component, EventEmitter, Input, Output, ChangeDetectionStrategy } from '@angular/core';
import { CardState } from '../integration-card-state';

@Component({
    selector: 'app-integration-panel',
    templateUrl: './integration-panel.component.html',
    styleUrl: './integration-panel.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class IntegrationPanelComponent {
  @Input({ required: true }) code!: string;
  @Input() iconClass: 'odoo' | 'infradoc' | 'vmware' = 'vmware';
  @Input({ required: true }) heading!: string;
  @Input() description = '';
  @Input({ required: true }) state!: CardState;
  @Input() okLabel = 'Conectado';

  @Output() test = new EventEmitter<void>();
  @Output() save = new EventEmitter<void>();

  get statusLabel(): string {
    switch (this.state.connectionStatus) {
      case 'ok':    return this.okLabel;
      case 'error': return 'Error';
      default:      return 'Sin probar';
    }
  }
}
