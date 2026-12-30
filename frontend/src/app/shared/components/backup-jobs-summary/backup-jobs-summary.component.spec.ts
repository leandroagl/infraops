import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { BackupJobsSummaryComponent } from './backup-jobs-summary.component';
import type { BackupJobResult, BackupJobStatus } from '../../../core/models/backup.models';

const job = (lastResult: BackupJobResult | null, jobId = String(Math.random())): BackupJobStatus => ({
  provider: 'VEEAM', jobId, jobName: jobId, jobType: 'Backup', isRunning: false,
  lastResult, lastMessage: null, lastRunAt: null, hoursAgo: 1, isStale: false,
});

@Component({
    template: `<app-backup-jobs-summary [jobs]="jobs"><span class="extra">lectura en vivo</span></app-backup-jobs-summary>`,
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
class HostComponent {
  jobs: BackupJobStatus[] = [];
}

describe('BackupJobsSummaryComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  const pills = (): string[] =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.d-sum-pill')).map(p => p.textContent!.trim());

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [BackupJobsSummaryComponent, HostComponent],
      imports: [CommonModule],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
  });

  it('muestra solo las pills con conteo > 0', () => {
    fixture.componentInstance.jobs = [job('Success'), job('Success'), job('Failed')];
    fixture.detectChanges();
    expect(pills()).toEqual(['2 Success', '1 Failed']);
  });

  it('sin jobs no muestra pills', () => {
    fixture.detectChanges();
    expect(pills()).toEqual([]);
  });

  it('proyecta contenido a la derecha', () => {
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.extra')?.textContent).toBe('lectura en vivo');
  });
});
