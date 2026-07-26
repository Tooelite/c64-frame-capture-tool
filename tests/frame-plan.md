# Geprüfter historischer Frameplan

## Standard: Start 1, Ende 2400, Offset 10

```text
BASIC: stepFrames(250)
SYS:   typeC64Text("SYS49152\r")
Start: stepFrames(11)

f00001.png: stepFrames(1), screenshot -> relatives Frame 12 nach SYS
...
f02400.png: stepFrames(1), screenshot -> relatives Frame 2411 nach SYS
```

## Teilbereich: Start 1201, Ende 2400, Offset 10

```text
Start: stepFrames(1211)
f01201.png -> relatives Frame 1212 nach SYS
f02400.png -> relatives Frame 2411 nach SYS
```

Die beiden Läufe liefern damit dieselbe zeitliche Zuordnung für identisch
benannte Frames, sofern PRG, SYS, BASIC-Wartezeit, Offset, Core und
Emulatorzustand identisch sind.
