import * as https from 'https';

// Un agente por modo, compartido: reutiliza conexiones y evita crear uno por request.
const verifying = new https.Agent({ rejectUnauthorized: true });
const acceptingSelfSigned = new https.Agent({ rejectUnauthorized: false });

/**
 * Agente HTTPS para una integración. `rejectUnauthorized: false` = acepta certificados autofirmados
 * (sin verificación: solo para equipos que no pueden tener uno válido, o con el check de la integración).
 */
export function tlsAgent(rejectUnauthorized: boolean): https.Agent {
  return rejectUnauthorized ? verifying : acceptingSelfSigned;
}
