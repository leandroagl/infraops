// Herramienta de exploración de la API de PRTG. Solo lectura (GET).
// Uso: npm run prtg:explore
// Credenciales: Admin → Integraciones (PRTG); si no están, env PRTG_URL, PRTG_API_TOKEN, PRTG_REJECT_UNAUTHORIZED.
// Imprime probes, sensores en alarma (status 4/5/13/14), devices y sensores ping. Nunca imprime ni guarda el token.
// Ver docs/prtg/api.md.
import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import axios from 'axios';
import * as https from 'https';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { IntegrationConfigModule } from '../integration-config/integration-config.module';
import { IntegrationConfigService } from '../integration-config/integration-config.service';

// Los JSON completos quedan fuera del repo, en la carpeta temporal del sistema.
const OUT = path.join(os.tmpdir(), 'infraops-prtg-explore');
const ALARM_STATUSES = [4, 5, 13, 14];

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

interface Creds { url: string; apiToken: string; rejectUnauthorized: boolean }
type Params = Array<[string, string | number]>;

async function loadCreds(cfg: IntegrationConfigService): Promise<Creds> {
  try {
    const c = await cfg.getPrtgDecrypted();
    console.log('Credenciales: Admin → Integraciones');
    return { ...c, url: c.url.replace(/\/+$/, '') };
  } catch (e: any) {
    console.log(`Credenciales de DB no disponibles (${e?.message}); uso variables de entorno`);
    const url = process.env.PRTG_URL;
    const apiToken = process.env.PRTG_API_TOKEN;
    if (!url || !apiToken) throw new Error('Faltan PRTG_URL y/o PRTG_API_TOKEN');
    return {
      url: url.replace(/\/+$/, ''),
      apiToken,
      rejectUnauthorized: (process.env.PRTG_REJECT_UNAUTHORIZED ?? 'false') === 'true',
    };
  }
}

function save(name: string, data: unknown) {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, name), JSON.stringify(data, null, 2));
}

const short = (v: unknown, n = 200) => (v === undefined ? '-' : JSON.stringify(v).slice(0, n));

async function main() {
  const app = await NestFactory.createApplicationContext(M, { logger: false });
  try {
    const creds = await loadCreds(app.get(IntegrationConfigService));
    const agent = new https.Agent({ rejectUnauthorized: creds.rejectUnauthorized });

    // URL sin token (para logs y dumps)
    const safeUrl = (p: string, params: Params) => {
      const qs = params.map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&');
      return `${creds.url}${p}${qs ? `?${qs}` : ''}`;
    };

    // GET con token en la query (apitoken); nunca se devuelve el token.
    const get = async (p: string, params: Params): Promise<{ ok: boolean; status: number; url: string; data: any }> => {
      const url = safeUrl(p, params);
      try {
        const r = await axios.get(`${creds.url}${p}`, {
          params: new URLSearchParams([...params.map(([k, v]) => [k, String(v)] as [string, string]), ['apitoken', creds.apiToken]]),
          httpsAgent: agent,
          timeout: 15000,
        });
        return { ok: true, status: r.status, url, data: r.data };
      } catch (e: any) {
        const status = e?.response?.status ?? 0;
        const msg = String(e?.message ?? e).split(creds.apiToken).join('***');
        console.log(`  ERROR ${status} ${url} -> ${msg}`);
        return { ok: false, status, url, data: null };
      }
    };

    const table = (content: string, columns: string, extra: Params = []): Params =>
      [['content', content], ['columns', columns], ['count', 5000], ...extra];

    console.log(`PRTG ${creds.url} (rejectUnauthorized=${creds.rejectUnauthorized})`);
    console.log(`Dumps en ${OUT}`);

    // 1. Probes
    console.log('\n══ 1. Probes');
    const probeCols = 'objid,name,status,status_raw,condition,message';
    const probes = await get('/api/table.json', table('probes', probeCols));
    if (probes.ok) {
      save('probes.json', { url: probes.url, data: probes.data });
      const rows: any[] = probes.data?.probes ?? [];
      console.log(`  ${rows.length} probes · claves: ${Object.keys(rows[0] ?? {}).join(',')}`);
      for (const r of rows) {
        console.log(`   · ${r.objid} ${r.name} status=${r.status} raw=${r.status_raw} condition=${short(r.condition)} message=${short(r.message, 80)}`);
      }
    }
    const needNodes = !probes.ok || !(probes.data?.probes ?? []).some((r: any) => r.condition !== undefined);
    if (needNodes) {
      console.log('  (sin campo condition claro) probando content=probenodes');
      const nodes = await get('/api/table.json', table('probenodes', 'objid,name,status,status_raw,condition,message,probe,probestatus,connected'));
      if (nodes.ok) {
        save('probenodes.json', { url: nodes.url, data: nodes.data });
        const rows: any[] = nodes.data?.probenodes ?? [];
        console.log(`  ${rows.length} probenodes · claves: ${Object.keys(rows[0] ?? {}).join(',')}`);
        for (const r of rows) console.log(`   · ${short(r, 250)}`);
      }
    }

    // 2. Sensores en alarma
    console.log('\n══ 2. Sensores en alarma (status 4, 5, 13, 14)');
    const sCols = 'objid,name,device,parentid,group,probe,status,status_raw,message,lastvalue,downtimesince,tags';
    const multi = await get('/api/table.json', table('sensors', sCols, ALARM_STATUSES.map(s => ['filter_status', s] as [string, number])));
    let multiRows: any[] = [];
    if (multi.ok) {
      save('sensors-alarm-multi.json', { url: multi.url, data: multi.data });
      multiRows = multi.data?.sensors ?? [];
      const byRaw = multiRows.reduce((a: Record<string, number>, r) => { a[r.status_raw] = (a[r.status_raw] ?? 0) + 1; return a; }, {});
      console.log(`  estilo repetido filter_status=4&filter_status=5...: ${multiRows.length} filas, por status_raw ${JSON.stringify(byRaw)}`);
    } else console.log('  estilo repetido: FALLÓ');

    const perStatus: any[] = [];
    for (const s of ALARM_STATUSES) {
      const r = await get('/api/table.json', table('sensors', sCols, [['filter_status', s]]));
      if (r.ok) {
        const rows: any[] = r.data?.sensors ?? [];
        save(`sensors-status-${s}.json`, { url: r.url, data: r.data });
        perStatus.push(...rows);
        console.log(`  un request por status ${s}: ${rows.length} filas`);
      }
    }
    console.log(`  total por status: ${perStatus.length} · multi: ${multiRows.length} -> ${multiRows.length === perStatus.length ? 'multi-filtro FUNCIONA' : 'DIFIEREN (revisar)'}`);
    const sample = (multiRows.length ? multiRows : perStatus).slice(0, 15);
    if (sample[0]) console.log(`  claves: ${Object.keys(sample[0]).join(',')}`);
    for (const r of sample) {
      console.log(`   · ${r.objid} ${r.name} | device=${r.device} parentid=${r.parentid} group=${r.group} probe=${r.probe} raw=${r.status_raw} down=${short(r.downtimesince, 40)} tags=${short(r.tags, 60)}`);
    }

    // 3. Devices
    console.log('\n══ 3. Devices');
    const dev = await get('/api/table.json', table('devices', 'objid,name,parentid,group,probe,status'));
    if (dev.ok) {
      save('devices.json', { url: dev.url, data: dev.data });
      const rows: any[] = dev.data?.devices ?? [];
      console.log(`  ${rows.length} devices · claves: ${Object.keys(rows[0] ?? {}).join(',')}`);
      for (const r of rows.slice(0, 10)) console.log(`   · ${short(r, 220)}`);
    }

    // 4. Sensores ping
    console.log('\n══ 4. Sensores ping (filter_tags=@tag(pingsensor))');
    const ping = await get('/api/table.json', table('sensors', 'objid,name,device,parentid,group,probe,status,status_raw,tags', [['filter_tags', '@tag(pingsensor)']]));
    if (ping.ok) {
      save('sensors-ping.json', { url: ping.url, data: ping.data });
      const rows: any[] = ping.data?.sensors ?? [];
      console.log(`  ${rows.length} sensores ping (muestra 20)`);
      for (const r of rows.slice(0, 20)) console.log(`   · ${r.objid} ${r.name} | device=${r.device} parentid=${r.parentid} tags=${short(r.tags, 80)}`);
    }
  } finally {
    await app.close();
  }
}

main().catch(e => { console.error('Error:', e?.message ?? e); process.exit(1); });
