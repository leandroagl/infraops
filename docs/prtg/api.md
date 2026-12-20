# API de PRTG usada por InfraOps

Documento de la API de PRTG que consume InfraOps (fuente PRTG de Monitoreo). Solo lectura (GET).

## Autenticación

- Parámetro de query `apitoken=<token>` en cada request (`/api/table.json?...&apitoken=...`).
- El PRTG de ONDRA usa certificado autofirmado: `rejectUnauthorized=false` (configurable en Admin → Integraciones).
- Timeout de 15 s. Nunca loguear el token.

## Exploración

```
cd backend && npm run prtg:explore
```

Toma las credenciales de Admin → Integraciones (PRTG) y, si no están, de `PRTG_URL`, `PRTG_API_TOKEN`,
`PRTG_REJECT_UNAUTHORIZED` (`true`/`false`, default `false`). Imprime probes, sensores en alarma, devices y
sensores ping; los JSON completos quedan en `os.tmpdir()/infraops-prtg-explore` (sin token).

## Endpoints usados

Todos `GET <url>/api/table.json` con `apitoken`, `count=*` (PRTG corta en 500 filas por defecto) y `content=`:

| Uso | content | columns | Filtros |
|---|---|---|---|
| Sensores en alarma | `sensors` | `objid,name,device,parentid,group,probe,status,status_raw,message,lastvalue,downtimesince,tags` | `filter_status=4&filter_status=5&filter_status=13&filter_status=14` (repetido) |
| Probes | `probes` | `objid,name,condition` | se filtra en el backend: solo filas con `condition` |

Link a un sensor: `<url>/sensor.htm?id=<objid>`. El cliente es `backend/src/integrations/prtg/prtg-api.service.ts`.

## Mapeo (verificado con explore 2026-12-20)

- `deviceObjid` = `parentid`; `deviceName` = `device`.
- **`content=probes` NO filtra probes:** devuelve todo el árbol (nodos internos con objid negativo, grupos, devices,
  sensores; ~550 filas). Las probes reales son las **únicas filas con `condition`** (`Connected` / `Disconnected`);
  hay grupos con el mismo nombre que una probe (ej. grupo `ONDRA` dentro de la probe `ONDRA`), por eso el filtro es obligatorio.
- `probeObjid`: los sensores solo traen el **nombre** de la probe (`probe`), se resuelve contra `getProbes()` ya filtrado
  (nombres únicos). Sin coincidencia: `0` + warn en el log. Los sensores del Core Server traen `probe = "None (autonomous)"` → sin cliente (no se muestran en Monitoreo).
- `connected` de una probe = `condition` sin "disconnect". (`status_raw` de una probe no indica conexión.)
- `message` viene con HTML (`<div class="status">...</div>`): se quitan los tags y se colapsan espacios.
- `downSince` = ahora − `downtimesince_raw` (segundos, ISO); `downtimesince` es solo texto ("76 d"). Vacío (ej. Warning, que no está en Down) = `null`. `tags` se separa por espacios, sin vacíos.
- Se descartan filas con `status_raw` fuera de 4, 5, 13, 14.
- Errores: mensaje legible (`PRTG respondió HTTP <código>` / `No se pudo conectar con PRTG: ...`), el token siempre se redacta.

## Uso en InfraOps

- `PrtgPollCron` (`backend/src/monitoring/prtg`) lee sensores en alarma + probes cada 1 min y guarda la foto en memoria; `/monitoreo` nunca le pega a PRTG directo.
- Una lectura fallida nunca recupera ni anota: tras 3 fallos seguidos avisa en la campana "PRTG no responde".
- Device caído = sensor con tag `pingsensor` en Down; probe sin conexión = probe con `condition` Disconnected.

## Pendiente de verificar con explore

- [x] Filtro multi-estado: el repetido devuelve lo mismo que un request por estado (54 = 22 + 31 + 1 + 0).
- [x] Resolución del objid por nombre: únicos entre las probes reales (filtradas por `condition`).
- [ ] Probe desconectada: `condition` = "Connected" verificado; el texto exacto de desconectada y qué devuelven sus sensores no se vio (todas conectadas al correr el explore).
- [x] Que el tag `pingsensor` existe en los sensores ping (`filter_tags=@tag(pingsensor)`).
