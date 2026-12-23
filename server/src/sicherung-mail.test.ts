import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backupMail, sendBackupMail } from './sicherung-mail.ts';

const COPY_FAILED = 'Sicherung: /var/backups/murmel/x.sql.gz (312K)\n[offsite] FEHLER: Hochladen gescheitert\n';

test('Sicherungsmail: unterscheidet fehlende Sicherung und fehlende Kopie', () => {
  const copy = backupMail(COPY_FAILED);
  assert.equal(copy.subject, 'Murmel: Kopie der Datensicherung gescheitert');
  assert.match(copy.text, /auf dem Server ist in Ordnung/);
  assert.match(copy.text, /Hochladen gescheitert/);
  const dump = backupMail('pg_dump: Verbindung abgelehnt\n');
  assert.equal(dump.subject, 'Murmel: Datensicherung gescheitert');
  assert.match(dump.text, /keine neue Sicherung/);
  assert.match(backupMail('').text, /\(keine Ausgabe\)/);
});

test('Sicherungsmail: an alle Admins; ein Fehlschlag hält die anderen nicht auf, keine Mail ist ein Fehler', async () => {
  const sent: string[] = [];
  const logs: string[] = [];
  const mailer = {
    async send(to: string) {
      if (to.startsWith('kaputt')) throw new Error('550');
      sent.push(to);
    },
  };
  const o = { mailer, output: COPY_FAILED, log: (m: string) => void logs.push(m) };
  await sendBackupMail({ ...o, admins: ['kaputt@example.org', 'a@example.org'] });
  assert.deepEqual(sent, ['a@example.org']);
  assert.deepEqual(logs, ['Mail an Admin gescheitert: 550', '1 von 2 Mails verschickt']);
  await assert.rejects(sendBackupMail({ ...o, admins: ['kaputt@example.org'] }), /keine Mail/);
  await assert.rejects(sendBackupMail({ ...o, admins: [] }), /nicht eingerichtet/);
  await assert.rejects(sendBackupMail({ ...o, mailer: null, admins: ['a@example.org'] }), /nicht eingerichtet/);
});
