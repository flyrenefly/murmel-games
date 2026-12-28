/**
 * Mail an die Admins, wenn die nächtliche Datenbanksicherung scheitert (deploy/server/backup.sh). Runs in
 * the API image as the compose service "sicherung-mail", without the database; the end of the backup's
 * output comes on stdin.
 */
import { text } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';
import { type Mailer, parseAdminEmails } from './konten.ts';
import { mailerFromEnv } from './mail.ts';

export function backupMail(output: string): { subject: string; text: string } {
  // backup.sh prints this line once the dump on the server is complete; only the copy comes after it
  const local = /^Sicherung: /m.test(output);
  return {
    subject: local ? 'Murmel: Kopie der Datensicherung gescheitert' : 'Murmel: Datensicherung gescheitert',
    text: `${local ? 'Die Sicherung auf dem Server ist in Ordnung, aber die verschlüsselte Kopie außer Haus ist gescheitert.' : 'Die Datenbanksicherung auf dem Server ist gescheitert, es gibt für diesen Lauf keine neue Sicherung.'}

Letzte Meldungen:

${output.trim().slice(-4000) || '(keine Ausgabe)'}

Der nächste Versuch läuft in der kommenden Nacht. Sofort neu starten, auf dem Server:
sudo systemctl start murmel-backup.service`,
  };
}

/** Mails every admin; throws unless at least one mail went out. */
export async function sendBackupMail(o: { mailer: Mailer | null; admins: string[]; output: string; log: (msg: string) => void }): Promise<void> {
  if (!o.mailer || !o.admins.length) throw new Error('Mailversand oder ADMIN_EMAILS nicht eingerichtet');
  const mail = backupMail(o.output);
  let sent = 0;
  for (const to of o.admins) {
    try {
      await o.mailer.send(to, mail.subject, mail.text);
      sent++;
    } catch (e) {
      o.log(`Mail an Admin gescheitert: ${e instanceof Error ? e.message : e}`);
    }
  }
  if (!sent) throw new Error('keine Mail verschickt');
  o.log(`${sent} von ${o.admins.length} Mails verschickt`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await sendBackupMail({
    mailer: mailerFromEnv(process.env),
    admins: parseAdminEmails(process.env.ADMIN_EMAILS),
    output: await text(process.stdin),
    log: (m) => console.log(`[mail] ${m}`),
  });
}
