import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { DocGapGroup } from '../../utils/doc-gaps';

/** Detalle de lo que falta en InfraDoc, una línea por equipo (popup de cierre y ficha de Equipo). */
@Component({
    selector: 'app-doc-gap-list',
    templateUrl: './doc-gap-list.component.html',
    styleUrl: './doc-gap-list.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class DocGapListComponent {
  @Input() groups: DocGapGroup[] = [];
}
