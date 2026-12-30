import { TestBed } from '@angular/core/testing';
import { DocGapListComponent } from './doc-gap-list.component';

describe('DocGapListComponent', () => {
  it('muestra una línea por equipo con sus datos separados por coma', () => {
    TestBed.configureTestingModule({ declarations: [DocGapListComponent] });
    const fixture = TestBed.createComponent(DocGapListComponent);
    fixture.componentRef.setInput('groups', [
      { name: 'SRV-01', items: ['Serie', 'Garantía'] },
      { name: 'SRV-02', items: ['URL BMC'] },
    ]);
    fixture.detectChanges();
    const rows = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('li'))
      .map(li => li.textContent!.replace(/\s+/g, ' ').trim());
    expect(rows).toEqual(['SRV-01 Serie, Garantía', 'SRV-02 URL BMC']);
  });
});
