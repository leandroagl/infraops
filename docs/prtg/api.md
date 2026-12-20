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

## Pendiente de verificar con explore

- [ ] Filtro multi-estado: `filter_status=4&filter_status=5&filter_status=13&filter_status=14` en un solo request vs un request por estado.
- [ ] Campo que da el objid del device y del probe de cada sensor (`parentid` = device; el probe puede requerir `content=devices` o `probenodes`).
- [ ] Cómo se representa un probe desconectado (campo y valores) y qué devuelven sus sensores.
- [ ] Que el tag `pingsensor` existe en los sensores ping (`filter_tags=@tag(pingsensor)`).
