import { Component, ChangeDetectionStrategy } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { expandCollapse, listHost, listItem, MOTION, prefersReducedMotion } from './motion';

@Component({
    template: `
    <div [@.disabled]="noMotion" @listHost>
      @if (open) {
        <div @expandCollapse class="body">cuerpo</div>
      }
      @for (r of rows; track r) {
        <div @listItem class="row">{{ r }}</div>
      }
    </div>`,
    animations: [expandCollapse, listHost, listItem],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
class HostComponent {
  open = false;
  rows = ['a', 'b'];
  noMotion = false;
}

describe('motion', () => {
  it('expone duraciones sutiles (≤ 200ms)', () => {
    expect(MOTION.fast).toBeLessThanOrEqual(200);
    expect(MOTION.base).toBeLessThanOrEqual(200);
    expect(MOTION.ease).toContain('cubic-bezier');
  });

  it('los triggers tienen los nombres que usan los templates', () => {
    expect(expandCollapse.name).toBe('expandCollapse');
    expect(listItem.name).toBe('listItem');
    expect(listHost.name).toBe('listHost');
  });

  it('se pueden usar en un template con *ngIf / *ngFor', async () => {
    TestBed.configureTestingModule({ imports: [NoopAnimationsModule], declarations: [HostComponent] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.body')).toBeNull();

    fixture.componentInstance.open = true;
    fixture.componentInstance.rows = ['a'];
    fixture.detectChanges();
    await fixture.whenStable(); // la fila que sale se quita al terminar su :leave
    expect(fixture.nativeElement.querySelector('.body')).not.toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.row').length).toBe(1);
  });

  describe('prefersReducedMotion', () => {
    it('true si el SO pide menos movimiento', () => {
      spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
      expect(prefersReducedMotion()).toBeTrue();
      expect(window.matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
    });

    it('false si no', () => {
      spyOn(window, 'matchMedia').and.returnValue({ matches: false } as MediaQueryList);
      expect(prefersReducedMotion()).toBeFalse();
    });
  });
});
