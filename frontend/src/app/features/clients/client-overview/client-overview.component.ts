import { Component, ChangeDetectionStrategy } from '@angular/core';

@Component({
    selector: 'app-client-overview',
    template: '<p class="tx-md" style="padding: 24px;">Overview — próximamente</p>',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class ClientOverviewComponent {}
