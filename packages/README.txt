Optionaler Offline-Eingang fuer direkte Paketarchive:

- romdevtools-0.87.1.tgz
- romdev-core-vice-0.10.0.tgz

Wenn beide Dateien gueltige gzip/tgz-Archive sind, verwendet Setup-Runtime.ps1
diese statt die beiden direkten Pakete vom npm-Registry abzurufen. Abhaengigkeiten,
die nicht bereits im npm-Cache vorhanden sind, koennen weiterhin Registry-Zugriff
benoetigen.

Ein bereits vollstaendig eingerichteter App-Ordner mit runtime/ und node_modules/
arbeitet danach ohne Installation und ohne Netzwerkzugriff.
