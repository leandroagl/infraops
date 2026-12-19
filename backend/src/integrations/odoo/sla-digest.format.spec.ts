import {
  DIGEST_MAX_ROWS,
  DigestTicket,
  buildDigestHtml,
  formatLocalDateTime,
  formatLocalTime,
  groupDigests,
  parseOdooDatetime,
  slaDayWindow,
} from './sla-digest.format';

const URL = 'https://o.test';

function ticket(partial: Partial<DigestTicket>): DigestTicket {
  return {
    id: 1,
    name: 'Ticket',
    userId: 5,
    deadline: new Date('2026-12-21T20:00:00Z'),
    slaKind: null,
    ...partial,
  };
}

describe('slaDayWindow', () => {
  it('devuelve ahora y la medianoche local del día siguiente en formato Odoo (UTC)', () => {
    expect(slaDayWindow(new Date('2026-12-21T12:00:00Z'))).toEqual({
      nowStr: '2026-12-21 12:00:00',
      endStr: '2026-12-22 03:00:00',
    });
  });

  it('usa la fecha local AR aunque en UTC ya sea el día siguiente', () => {
    // 23:30 AR del 21 = 02:30 UTC del 22
    expect(slaDayWindow(new Date('2026-12-22T02:30:00Z')).endStr).toBe('2026-12-22 03:00:00');
  });

  it('cruza fin de mes y de año', () => {
    expect(slaDayWindow(new Date('2026-12-31T15:00:00Z')).endStr).toBe('2027-01-01 03:00:00');
  });
});

describe('parseOdooDatetime', () => {
  it('interpreta el datetime naive de Odoo como UTC', () => {
    expect(parseOdooDatetime('2026-12-21 20:30:00').toISOString()).toBe('2026-12-21T20:30:00.000Z');
  });
});

describe('formato local AR', () => {
  it('formatLocalDateTime → dd/mm/yyyy HH:MM en UTC-3', () => {
    expect(formatLocalDateTime(new Date('2026-12-20T13:05:00Z'))).toBe('20/12/2026 10:05');
  });

  it('formatLocalTime → HH:MM en UTC-3', () => {
    expect(formatLocalTime(new Date('2026-12-21T20:30:00Z'))).toBe('17:30');
  });

  it('formatLocalDateTime usa el día local de madrugada UTC', () => {
    expect(formatLocalDateTime(new Date('2026-12-22T01:00:00Z'))).toBe('21/12/2026 22:00');
  });
});

describe('groupDigests', () => {
  const now = new Date('2026-12-21T12:00:00Z');

  it('separa vencidos (deadline < ahora) de los que vencen hoy', () => {
    const [d] = groupDigests([
      ticket({ id: 1, deadline: new Date('2026-12-20T10:00:00Z') }),
      ticket({ id: 2, deadline: new Date('2026-12-21T18:00:00Z') }),
    ], now);
    expect(d.overdue.map(t => t.id)).toEqual([1]);
    expect(d.dueToday.map(t => t.id)).toEqual([2]);
  });

  it('un ticket que vence exactamente ahora va a "vencen hoy"', () => {
    const [d] = groupDigests([ticket({ id: 3, deadline: new Date(now) })], now);
    expect(d.overdue).toEqual([]);
    expect(d.dueToday.map(t => t.id)).toEqual([3]);
  });

  it('agrupa por usuario respetando el orden recibido', () => {
    const result = groupDigests([
      ticket({ id: 1, userId: 5, deadline: new Date('2026-12-21T13:00:00Z') }),
      ticket({ id: 2, userId: 6, deadline: new Date('2026-12-21T14:00:00Z') }),
      ticket({ id: 3, userId: 5, deadline: new Date('2026-12-21T15:00:00Z') }),
    ], now);
    expect(result.map(d => d.userId)).toEqual([5, 6]);
    expect(result[0].dueToday.map(t => t.id)).toEqual([1, 3]);
    expect(result[1].dueToday.map(t => t.id)).toEqual([2]);
  });

  it('sin tickets → lista vacía', () => {
    expect(groupDigests([], now)).toEqual([]);
  });
});

describe('buildDigestHtml', () => {
  const overdueTicket = ticket({ id: 42, name: 'Caída VPN', deadline: new Date('2026-12-20T13:05:00Z') });
  const todayTicket = ticket({ id: 43, name: 'Impresora', deadline: new Date('2026-12-21T20:30:00Z') });

  it('arma los dos bloques con links, fecha de vencido y hora de hoy', () => {
    const html = buildDigestHtml({ userId: 5, overdue: [overdueTicket], dueToday: [todayTicket] }, URL);
    expect(html).toContain('<p><b>Vencidos (1)</b></p>');
    expect(html).toContain('<p><b>Vencen hoy (1)</b></p>');
    expect(html.indexOf('Vencidos')).toBeLessThan(html.indexOf('Vencen hoy'));
    expect(html).toContain(
      '<li><a href="https://o.test/mail/view?model=helpdesk.ticket&res_id=42">Caída VPN</a> - venció el 20/12/2026 10:05</li>',
    );
    expect(html).toContain(
      '<li><a href="https://o.test/mail/view?model=helpdesk.ticket&res_id=43">Impresora</a> - vence a las 17:30</li>',
    );
  });

  it('omite el bloque vacío', () => {
    const html = buildDigestHtml({ userId: 5, overdue: [], dueToday: [todayTicket] }, URL);
    expect(html).not.toContain('Vencidos');
  });

  it('escapa el nombre del ticket', () => {
    const html = buildDigestHtml(
      { userId: 5, overdue: [], dueToday: [ticket({ name: `<b>A&B</b> "x" 'y'` })] }, URL,
    );
    expect(html).toContain('&lt;b&gt;A&amp;B&lt;/b&gt; &quot;x&quot; &#39;y&#39;');
    expect(html).not.toContain('<b>A&B</b>');
  });

  it('etiqueta el tipo de SLA si se conoce', () => {
    const html = buildDigestHtml({
      userId: 5,
      overdue: [],
      dueToday: [
        ticket({ id: 1, name: 'Uno', slaKind: 'FIRST_RESPONSE' }),
        ticket({ id: 2, name: 'Dos', slaKind: 'RESOLUTION' }),
        ticket({ id: 3, name: 'Tres', slaKind: null }),
      ],
    }, URL);
    expect(html).toContain('>Uno</a> · 1ª respuesta - vence a las');
    expect(html).toContain('>Dos</a> · resolución - vence a las');
    expect(html).toContain('>Tres</a> - vence a las');
  });

  it(`corta en ${DIGEST_MAX_ROWS} filas por bloque y agrega "Y N más."`, () => {
    const many = Array.from({ length: 25 }, (_, i) =>
      ticket({ id: i + 1, deadline: new Date('2026-12-20T10:00:00Z') }));
    const html = buildDigestHtml({ userId: 5, overdue: many, dueToday: [] }, URL);
    expect(html).toContain('<p><b>Vencidos (25)</b></p>');
    expect(html.match(/<li>/g)).toHaveLength(20);
    expect(html).toContain('</ul><p>Y 5 más.</p>');
  });

  it('sin corte no agrega "Y N más."', () => {
    const html = buildDigestHtml({ userId: 5, overdue: [overdueTicket], dueToday: [] }, URL);
    expect(html).not.toContain('más.');
  });
});
