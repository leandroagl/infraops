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
| Probes | `probes` | `objid,name,status,status_raw` | - |

Link a un sensor: `<url>/sensor.htm?id=<objid>`. El cliente es `backend/src/integrations/prtg/prtg-api.service.ts`.

## Mapeo (supuestos, ver pendientes)

- `deviceObjid` = `parentid`; `deviceName` = `device`.
- `probeObjid`: los sensores solo traen el **nombre** de la probe (`probe`), se resuelve cruzando contra los nombres de `getProbes()`. Sin coincidencia: `0`.
- `connected` de una probe = `status_raw !== 5` (Down).
- `message` viene con HTML (`<div class="status">...</div>`): se quitan los tags y se colapsan espacios.
- `downtimesince` vacío, `-` o ausente = `null`. `tags` se separa por espacios, sin vacíos.
- Se descartan filas con `status_raw` fuera de 4, 5, 13, 14.
- Errores: mensaje legible (`PRTG respondió HTTP <código>` / `No se pudo conectar con PRTG: ...`), el token siempre se redacta.

## Uso en InfraOps

- `PrtgPollCron` (`backend/src/monitoring/prtg`) lee sensores en alarma + probes cada 1 min y guarda la foto en memoria; `/monitoreo` nunca le pega a PRTG directo.
- Una lectura fallida nunca recupera ni anota: tras 3 fallos seguidos avisa en la campana "PRTG no responde".
- Device caído = sensor con tag `pingsensor` en Down; probe sin conexión = probe con `status_raw = 5`.

## Pendiente de verificar con explore

- [ ] Filtro multi-estado: `filter_status=4&filter_status=5&filter_status=13&filter_status=14` en un solo request vs un request por estado.
- [ ] Resolución del objid de la probe por **nombre** (supuesto); alternativa: `content=devices` / `probenodes`. Verificar que los nombres de probe sean únicos.
- [ ] Campo que representa una probe desconectada: se asume `status_raw = 5` (Down) en `content=probes`; verificar y qué devuelven sus sensores.
- [ ] Que el tag `pingsensor` existe en los sensores ping (`filter_tags=@tag(pingsensor)`).
