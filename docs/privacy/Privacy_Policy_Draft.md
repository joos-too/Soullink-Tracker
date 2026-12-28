# Datenschutzerklärung: Recherche und offene Betriebsangaben

Stand: 27. Dezember 2026. Der deutsche Entwurf wird unter `/privacypolicy` angezeigt,
auch bei englischer Oberflächensprache. Textquelle: `src/locales/privacyPolicy.de.ts`.

## Zugrunde gelegter Betrieb

- Laut Betreiber laufen Frontend, Datenbank und Authentifizierung auf dem eigenen
  Hetzner-Server mit Standort in Deutschland. Ein Auftragsverarbeitungsvertrag
  mit Hetzner ist abgeschlossen. Diese Angaben wurden am 18. Oktober 2026 bestätigt.
- Der Betreiber hat das Hetzner-Webhosting (Produktgruppe S, M, L oder XL) als
  Quelle des SMTP-Dienstes für System-E-Mails bestätigt. Hetzner nennt Nürnberg
  als Webhosting-Standort und eine Frist von sieben Tagen für
  Mailserver-Protokolle. [Hetzner zu Standorten und Protokollen](https://docs.hetzner.com/de/general/company-and-policy/data-protection-at-hetzner/)
- Im Produktionsbetrieb sammelt Vector Dienstprotokolle. Logflare speichert die
  Ereignisse in PostgreSQL in der Datenbank `_supabase`. Die Löschvorschau erfasste
  neun Logflare-Ereignistabellen und die Auth-Audit-Tabelle.
- Die Standard-Vector-Konfiguration erfasst unter anderem Anfragezeitpunkte,
  Pfade, Methoden, Antwortstatus, User-Agent, Referrer und Verbindungsadressen.
  Authentifizierungsprotokolle übernehmen dienstabhängige strukturierte Felder.
- Der Rootless-Docker-Daemon und der Host-Reverse-Proxy Nginx schreiben in das
  Systemjournal. Für das Journal sind sechs Tage Aufbewahrung und stündliche
  Rotation eingestellt. Der Betreiber bestätigte, dass der neue Nginx-Testzugriff
  nach dem rsyslog-Filter im Journal und ohne zusätzlichen Eintrag in den
  geprüften Dateien ankam. Für Auth-Audit- und Logflare-Ereignisse ist ein
  stündlicher Löschlauf mit einer Vorlaufzeit von einer Stunde zur
  Siebentagesfrist eingerichtet.
- Die produktive Datenbank wurde verschlüsselt auf eine Hetzner Storage Box BX11
  mit 1 TB Speicherkapazität gesichert. Der Betreiber hat Tarif, Kapazität,
  Standort in Deutschland und die Abdeckung durch den Auftragsverarbeitungsvertrag
  mit Hetzner bestätigt. Auf Betreiberseite hat nur der Verantwortliche
  persönlichen Zugriff, der Sicherungsdienst verwendet einen eigenen
  Übertragungsschlüssel. Eine isolierte Wiederherstellung einschließlich Anmeldung
  und Tracker-Zugriff war erfolgreich. Der Zeitplan sieht alle zwölf Stunden eine
  Sicherung und eine automatische Löschung nach 14 Tagen vor. Die Protokolldaten
  von Auth-Audit und Logflare sind aus dem regulären Sicherungsumfang ausgenommen.
  Siehe [Betriebsdokumentation](../production-operations.md#backup-and-recovery-decisions).
- Hetzner nennt für Zugriffsprotokolle der Produktgruppe Storage Box 14 Tage auf
  dem Host und zusätzlich ein Jahr im Protokollspeicher. Die Produktgruppe deckt
  die bestätigte BX11 ab. Die Fristen sind Anbieterangaben. Ob Hetzner die
  Protokolle im internen System tatsächlich fristgerecht entfernt, kann der
  Betreiber über die Storage Box nicht selbst kontrollieren. Bei einer
  abweichenden Vereinbarung oder Bedarf an einem individuellen Nachweis kann der
  Betreiber Hetzner um eine schriftliche Bestätigung bitten.
  [Hetzner zu Zugriffsprotokollen](https://docs.hetzner.com/de/general/company-and-policy/data-protection-at-hetzner/#logdateien-bei-storage-box-und-storage-share)
- Uptime Kuma überwacht die Sicherungs- und Löschläufe. Der Betreiber hat
  bestätigt, dass die Discord-Betriebsalarme keine geschützten Inhalte enthalten.
  Die dokumentierte Anbindung sendet technische Statusmeldungen zum jeweiligen
  Lauf. Zugriff und Aufbewahrung dieser Meldungen werden in der Betriebsdokumentation
  erfasst.

## SMTP-Prüfung für Hetzner-Webhosting

- Die [Webhosting-Servicevereinbarung](https://www.hetzner.com/de/legal/webhosting/)
  umfasst SMTP. Die [Anleitung zur Mailkonto-Konfiguration](https://docs.hetzner.com/de/managed/email/set-up-email-account/setting-up-an-email-account/)
  nennt `mail.your-server.de` als Postausgangsserver für Webhosting und Managed
  Server. Der Hostname allein unterscheidet die beiden Produktgruppen daher nicht.
- Hetzner betreibt Webhosting in Nürnberg und speichert dessen Sicherungen
  innerhalb der EU. Die Mailserver-Protokolle werden nach sieben Tagen automatisch
  gelöscht. In konsoleH lassen sich Zustellvorgänge für bis zu sieben Tage
  einsehen. [Hetzner zu Standorten und Protokollen](https://docs.hetzner.com/de/general/company-and-policy/data-protection-at-hetzner/) · [Hetzner zu Maillogs](https://docs.hetzner.com/de/managed/email/maillogs-mailsystem/)
- Bei vorübergehenden Zustellfehlern versucht Hetzner die Zustellung später
  erneut. In der Maillog-Dokumentation steht keine Höchstdauer für die
  Zwischenspeicherung der Nachricht. Die Siebentagesfrist betrifft die Protokolle.
  Hetzner nennt separat 14 Tage für Webhosting-Sicherungen, aus denen sich auch
  E-Mails in Postfächern wiederherstellen lassen. [Hetzner zu Wiederherstellungen](https://docs.hetzner.com/de/managed/administration-on-konsoleh/backup/)
- Der vorliegende AV-Vertrag knüpft in § 1 Abs. 1 an den jeweiligen Hauptvertrag
  an. Anlage 1 erfasst Kommunikationsdaten einschließlich E-Mail. Der Betreiber
  hat denselben Auftraggeber für den AV-Vertrag und das Webhosting bestätigt.
  SMTP gehört zur Webhosting-Leistung und ist damit bei der Verarbeitung im
  Auftrag vom AV-Vertrag erfasst. [Hetzner zum AV-Vertrag](https://docs.hetzner.com/de/general/company-and-policy/data-protection-at-hetzner/)
- Der AV-Vertrag und die geprüfte Produktdokumentation nennen keine maximale
  Warteschlangendauer. Der Entwurf nennt deshalb die erfolgreiche Zustellung oder
  das endgültige Ende der Zustellversuche als Kriterium für die Dauer der
  Zwischenspeicherung. Eine konkrete Höchstdauer ergänzen, sobald Hetzner sie für
  den eingesetzten Dienst bestätigt. [Art. 13 Abs. 2 Buchst. a DSGVO](https://eur-lex.europa.eu/eli/reg/2016/679/oj/de) · [Leitlinien zur Transparenz, Anhang](https://www.datenschutz-bayern.de/datenschutzreform2018/wp260rev01_de.pdf#page=49)

## Vor einer abschließenden Veröffentlichung bestätigen

1. Einen ausgeführten produktiven Löschlauf für die zehn Datenbank-Protokollquellen
   dokumentieren und den ältesten verbleibenden Ereigniszeitpunkt je Quelle prüfen.
   Nach Ablauf einer vollen Aufbewahrungsperiode auch das Systemjournal und
   verbleibende Dateikopien von Docker, Nginx und rsyslog sowie weitere Ziele prüfen.
2. Den ersten planmäßigen Sicherungslauf und die tatsächliche Löschung eines vollständigen Sicherungssatzes
   nach 14 Tagen belegen. Ausschluss von aktiven Snapshots prüfen und verbleibende
   Snapshots, manuelle Exporte und Migrationskopien separat erfassen. Bei einer
   Wiederherstellung mit einem vor der Löschung gesicherten Testkonto die erneute
   Löschung vor Wiederfreigabe prüfen.
3. Die Erforderlichkeit der jeweiligen dauerhaften lokalen Einstellungen prüfen.
   Für die zeitliche Nachvollziehbarkeit der Bildentscheidung die tatsächlichen
   Deployment- und Rollback-Zeitpunkte mit dem ausgelieferten Commit dokumentieren
   und ältere Texte und Dialogabläufe erhalten (siehe unten).

Der Entwurf unterscheidet den eingerichteten Betrieb von der noch ausstehenden
Prüfung der tatsächlichen Löschung und der vertraglichen Bedingungen.

## GitHub-Bildabrufe: DPF-Prüfung vom 18. Oktober 2026

- Das offizielle DPF-Register führt GitHub (Teilnehmer 6174) als aktiv für das
  EU–US DPF und Non-HR Data. Als nächsten Rezertifizierungstermin nennt es den 3. August 2027; das ist kein pauschales Ablaufdatum des Datenschutzes.
- Der Eintrag nennt ausdrücklich Website-Besucher sowie Geräteinformationen
  einschließlich IP-Adressen und verweist auf GitHubs allgemeine
  Datenschutzerklärung. Die Teilnahme ist damit nicht auf Mitarbeiterdaten oder
  zahlende Enterprise-Kunden beschränkt.
- GitHubs Datenschutzerklärung nennt die DPF-Teilnahme und die Verarbeitung von
  IP-Adressen und Anfragedaten. Die Europäische Kommission führt die USA für am
  DPF teilnehmende Unternehmen weiterhin unter den Angemessenheitsbeschlüssen.
- Einordnung für diese App: Die Verbindungsdaten beim öffentlichen Abruf von
  PokeAPI-Sprites über `raw.githubusercontent.com` lassen sich dem beschriebenen
  Besucher- und Dienstdatenumfang zuordnen. Das ist eine Schlussfolgerung aus
  Registerumfang und Datenschutzhinweisen; eine gesonderte Bestätigung speziell
  dieser Domain wurde nicht gefunden. Der Entwurf benennt für Übermittlungen an
  GitHub, Inc. in den USA daher Art. 45 DSGVO und das EU–US DPF.
- Der bisherige pauschale Recherchepunkt zur GitHub-Transfergrundlage ist damit
  bearbeitet. Die Einwilligung zur Bildanzeige bleibt eigenständig erforderlich.
  Bei Konten wird die letzte Entscheidung wie unten beschrieben mit einem
  Zeitpunkt gespeichert, bei Gästen nur für die Tab-Sitzung ohne Zeitstempel.
  DPF-Status, Beschluss und Anbieterangaben sind bei späteren
  Überarbeitungen erneut zu prüfen.

## Bildentscheidung mit Zeitstempel

- Bei Konten speichert `profiles.allow_image_loading` die letzte Entscheidung.
  `image_consent_updated_at` enthält den Zeitpunkt der letzten ausdrücklichen
  Auswahl, einschließlich Ablehnung und Widerruf. Ein Datenbank-Trigger setzt
  beide Angaben im selben Schreibvorgang; der Browser darf den Zeitpunkt nicht
  vorgeben. Andere Profiländerungen und erneutes Einlesen verändern ihn nicht.
- Bei Gästen enthält `sessionStorage` unter `soullink:allowImageLoading` nur die
  Entscheidung als `"true"` oder `"false"` für die Tab-Sitzung, ohne Zeitstempel.
  Es erfolgt keine Übermittlung dieser Gastentscheidung an die Datenbank. Bei gesperrtem
  Browserspeicher bleibt die Entscheidung nur im Arbeitsspeicher.
- Eine neue ausdrückliche Auswahl ersetzt die vorherige Entscheidung und bei
  Konten deren Zeitpunkt. Es werden weder eine Entscheidungshistorie noch eine Textversion,
  Gastkennung, zusätzliche IP-Adresse oder eine neue Aufbewahrungsfrist erfasst.
  Vorhandene lokale Entscheidungen ohne Zeitpunkt erhalten keinen erfundenen
  Zeitstempel. Laut Betreiber war der bisherige Einwilligungsablauf noch nicht live.
- Texte und Dialogabläufe beider Sprachen bleiben über die Git-Historie erhalten.
  Für die betriebliche Dokumentation sind erfolgreiche Deployments und Rollbacks
  je Umgebung mit tatsächlichem Zeitpunkt und Commit zu archivieren. Ein Commit-
  oder Build-Zeitpunkt allein belegt nicht den Zeitpunkt der Veröffentlichung.
  Dies ist eine Betriebsaufgabe; die Zeitstempel-Migration erzeugt kein
  Deployment-Archiv. Screenshots der Dialoge und Tests der Bildsperre ergänzen
  die Prozessdokumentation.
- Grenze der Zuordnung: Ein länger geöffneter Tab oder eine zwischengespeicherte
  Seite kann beim Klick noch ein älteres Release anzeigen. Auch die gewählte
  Sprache lässt sich aus dem Zeitstempel allein nicht ermitteln. Der Zeitstempel
  und die Release-Dokumentation ermöglichen eine zeitliche Einordnung, garantieren
  aber keine eindeutige Rekonstruktion des tatsächlich angezeigten Texts.
- Die DSK beschreibt in ihrer Orientierungshilfe Digitale Dienste, Randnummern
  84–85, einen Nachweis über dokumentierte Prozesse und gespeicherte Entscheidungen.
  Die Dokumentation umfasst auch frühere Texte, Konfigurationen und technische
  Abläufe. Ein zusätzliches personenbezogenes Ereignisprotokoll wird mit dieser
  Umsetzung nicht eingeführt.

## Primärquellen

- [Supabase: Selbsthosting, Unterschiede zur Cloud, Verantwortung für Backups](https://supabase.com/docs/guides/self-hosting)
- [Offizieller Logs-Compose-Override: Logflare und PostgreSQL-Backend](https://github.com/supabase/supabase/blob/master/docker/docker-compose.logs.yml)
- [Offizielle Vector-Konfiguration: Protokollquellen und Felder](https://github.com/supabase/supabase/blob/master/docker/volumes/logs/vector.yml)
- [Supabase: Analytics-Konfiguration](https://supabase.com/docs/guides/self-hosting/analytics/config)
- [GitHub: Datenkategorien und internationale Übermittlungen](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement)
- [Offizielles DPF-Register: GitHub, Teilnehmer 6174](https://www.dataprivacyframework.gov/participant/6174)
- [Europäische Kommission: geltende Angemessenheitsbeschlüsse](https://commission.europa.eu/law/law-topic/data-protection/international-dimension-data-protection/adequacy-decisions_en)
- [Hetzner: Impressum](https://www.hetzner.com/de/legal/legal-notice/)
- [Hetzner: Datenschutz und Auftragsverarbeitung](https://docs.hetzner.com/de/general/company-and-policy/data-protection-at-hetzner/)
- [Discord: Datenschutzerklärung und Aufbewahrung](https://discord.com/privacy)
- [DSGVO, insbesondere Art. 6, 7, 13, 15–22, 28 und 44 ff.](https://eur-lex.europa.eu/eli/reg/2016/679/oj?locale=de)
- [DSK: Orientierungshilfe Digitale Dienste, insbesondere Randnummern 84–85](https://www.datenschutzkonferenz-online.de/media/oh/OH_Digitale_Dienste.pdf)
- [§ 25 TDDDG](https://www.gesetze-im-internet.de/ttdsg/__25.html)

Die recherchierten Upstream-Konfigurationen beschreiben Standards, nicht den
ausgelesenen Istzustand des Produktionsservers.
