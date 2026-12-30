import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SortToggleComponent } from './sort-toggle.component';

describe('SortToggleComponent', () => {
  let fixture: ComponentFixture<SortToggleComponent>;
  let component: SortToggleComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NoopAnimationsModule, MatButtonModule, MatTooltipModule],
      declarations: [SortToggleComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(SortToggleComponent);
    component = fixture.componentInstance;
  });

  it('muestra el orden actual', () => {
    component.sort = 'asc';
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('A→Z');

    component.sort = 'desc';
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Z→A');
  });

  it('al hacer click emite el orden opuesto', () => {
    component.sort = 'asc';
    fixture.detectChanges();
    let emitted: string | undefined;
    component.sortChange.subscribe(d => (emitted = d));

    fixture.debugElement.query(By.css('button')).nativeElement.click();

    expect(emitted).toBe('desc');
  });

  it('en modo compacto no muestra la etiqueta, solo el orden', () => {
    component.compact = true;
    component.label = 'Cliente';
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('A→Z');
    expect(text).not.toContain('Cliente');
    expect(fixture.nativeElement.querySelector('.sort-toggle--compact')).not.toBeNull();
  });
});
