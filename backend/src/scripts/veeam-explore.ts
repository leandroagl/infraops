// Herramienta de exploración de la API REST de Veeam B&R. Solo lectura (GET).
// Recorre los servidores de Admin → Backups (habilitados) con las credenciales globales.
// Uso: npm run veeam:explore -- [filtro por cliente o host]
// Imprime por job: schedule, retención, GFS, modo de fulls, sesiones del mes y una muestra de taskSessions.
// Ver docs/veeam/api.md.
import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import axios, { AxiosInstance } from 'axios';
import * as https from 'https';
import * as fs from 'fs';
import * as path from 'path';

import * as os from 'os';
import { IntegrationConfigModule } from '../integration-config/integration-config.module';
import { IntegrationConfigService } from '../integration-config/integration-config.service';

// Los JSON completos quedan fuera del repo, en la carpeta temporal del sistema.
const OUT = path.join(os.tmpdir(), 'infraops-veeam-explore');
const VERSIONS = ['1.2-rev0', '1.1-rev2', '1.1-rev1', '1.1-rev0', '1.0-rev2', '1.0-rev1', '1.0-rev0'];

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: process.env.DB_HOST ?? 'localhost',
      port: parseInt(process.env.DB_PORT ?? '5432', 10),
      username: process.env.DB_USER ?? 'postgres',
      password: process.env.DB_PASSWORD ?? '',
      database: process.env.DB_NAME ?? 'infraops',
      entities: [__dirname + '/../**/*.entity{.ts,.js}'],
      synchronize: false,
    }),
    IntegrationConfigModule,
  ],
})
class M {}

const agent = new https.Agent({ rejectUnauthorized: false });

async function auth(base: string, user: string, pass: string): Promise<{ http: AxiosInstance; version: string }> {
  for (const v of VERSIONS) {
    try {
      const r = await axios.post(`${base}/api/oauth2/token`,
        `grant_type=password&username=${encodeURIComponent(user)}&password=${encodeURIComponent(pass)}`,
        { headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'x-api-version': v }, httpsAgent: agent, timeout: 15000 });
      const http = axios.create({
        baseURL: base, httpsAgent: agent, timeout: 60000,
        headers: { Authorization: `Bearer ${r.data.access_token}`, 'x-api-version': v, Accept: 'application/json' },
      });
      return { http, version: v };
    } catch (e: any) {
      if (e?.response?.status === 400) continue;
      throw e;
    }
  }
  throw new Error('sin versión compatible');
}

async function get(http: AxiosInstance, url: string, params?: Record<string, unknown>): Promise<{ status: number; data: any }> {
  try {
    const r = await http.get(url, { params });
    return { status: r.status, data: r.data };
  } catch (e: any) {
    return { status: e?.response?.status ?? 0, data: e?.response?.data ?? String(e?.message) };
  }
}

function save(name: string, data: unknown) {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, name), JSON.stringify(data, null, 2));
}

const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

const short = (v: unknown, n = 400) => (v === undefined ? '-' : JSON.stringify(v).slice(0, n));

async function explore(label: string, host: string, port: number, user: string, pass: string) {
  const base = `https://${host}:${port}`;
  const tag = label.replace(/[^a-z0-9]+/gi, '_');
  console.log(`\n══ ${label} (${host}:${port})`);
  const { http, version } = await auth(base, user, pass);
  const info = await get(http, '/api/v1/serverInfo');
  save(`${tag}-serverInfo.json`, info.data);
  console.log(`  API ${version} · VBR ${info.data?.buildVersion ?? info.status} · name=${info.data?.name ?? '-'}`);

  const jobs = await get(http, '/api/v1/jobs', { limit: 500 });
  const jobList: any[] = jobs.data?.data ?? [];
  save(`${tag}-jobs.json`, jobs.data);
  console.log(`  jobs: ${jobList.length} [${[...new Set(jobList.map(j => j.type))].join(', ')}]`);

  // sesiones del mes (una sola llamada, se agrupan por jobId)
  const ses = await get(http, '/api/v1/sessions', { limit: 1000, createdAfterFilter: monthStart.toISOString() });
  const sesList: any[] = ses.data?.data ?? [];
  save(`${tag}-sessions-month.json`, ses.data);
  console.log(`  sesiones del mes: ${ses.status} · ${sesList.length} [tipos: ${[...new Set(sesList.map(s => s.sessionType))].join(', ')}]`);

  let taskSample = false;
  for (const j of jobList) {
    // detalle individual (por si el listado viene recortado)
    const d = await get(http, `/api/v1/jobs/${j.id}`);
    const job = d.status === 200 ? d.data : j;
    save(`${tag}-job-${String(j.name).replace(/[^a-z0-9]+/gi, '_')}.json`, job);
    const st = job.storage ?? {};
    const adv = st.advancedSettings ?? {};
    console.log(`   · ${job.name} [${job.type}${job.isDisabled ? ', OFF' : ''}] keys=${Object.keys(job).join(',')}`);
    console.log(`     schedule: ${short(job.schedule)}`);
    console.log(`     retention: ${short(st.retentionPolicy)}`);
    console.log(`     gfs: ${short(st.gfsPolicy)}`);
    console.log(`     modo: ${adv.backupModeType ?? '-'} · synthetic: ${short(adv.synthenticFulls ?? adv.syntheticFulls, 250)} · active: ${short(adv.activeFulls, 250)}`);
    if (job.type !== 'Backup') console.log(`     (no-Backup) storage keys=${Object.keys(st).join(',')} · otras: ${short(job.retention ?? job.replicaSettings ?? job.destination, 250)}`);

    const js = sesList.filter(s => s.jobId === j.id);
    const res = js.reduce((a: Record<string, number>, s) => { const k = `${s.result?.result ?? s.result ?? '?'}`; a[k] = (a[k] ?? 0) + 1; return a; }, {});
    const days = [...new Set(js.map(s => String(s.creationTime).slice(0, 10)))].sort();
    console.log(`     sesiones mes: ${js.length} ${JSON.stringify(res)} días=${days.map(d => d.slice(8)).join(',')}`);

    // resultado por VM dentro de una sesión (una muestra por servidor, preferentemente de un job multi-VM)
    const multi = (job.virtualMachines?.includes ?? []).length > 1;
    if (js[0] && (!taskSample || multi)) {
      const ts = await get(http, `/api/v1/sessions/${js[0].id}/taskSessions`, { limit: 100 });
      save(`${tag}-taskSessions-${multi ? 'multi' : 'sample'}.json`, ts.data);
      const tl: any[] = ts.data?.data ?? [];
      console.log(`     taskSessions: ${ts.status} · ${tl.map(t => `${t.name}=${t.result?.result ?? t.result ?? t.state}`).join(', ')} keys=${Object.keys(tl[0] ?? {}).join(',')}`);
      taskSample = true;
    }
  }
}

async function main() {
  const filter = process.argv[2]?.toLowerCase();
  const app = await NestFactory.createApplicationContext(M, { logger: false });
  try {
    const ds = app.get(DataSource);
    const cfg = app.get(IntegrationConfigService);
    const { username, password } = await cfg.getVeeamConfigDecrypted();
    const rows: any[] = await ds.query(
      `SELECT client_name, host, port FROM veeam_client_configs WHERE is_enabled = true ORDER BY client_name`);
    const targets = rows.filter(r => !filter || `${r.client_name} ${r.host}`.toLowerCase().includes(filter));
    console.log(`Servidores Veeam habilitados: ${rows.length} · explorando ${targets.length}`);
    for (const t of targets) {
      try { await explore(t.client_name || t.host, t.host, t.port, username, password); }
      catch (e: any) { console.log(`\n══ ${t.client_name}: ERROR ${e?.response?.status ?? ''} ${e?.message}`); }
    }
  } finally {
    await app.close();
  }
}

main().catch(e => { console.error('Error:', e?.message ?? e); process.exit(1); });
