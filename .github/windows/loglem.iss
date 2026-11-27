; Installatore classico di Loglem per Windows (Inno Setup 6).
; Compilazione: ISCC /DMyAppVersion=0.1.7 .github\windows\loglem.iss
; Si aspetta target\release\loglem.exe già compilato (ed eventualmente firmato).

#ifndef MyAppVersion
  #define MyAppVersion "0.0.0"
#endif
#define MyAppName "Loglem"
#define MyAppURL "https://github.com/danielegithub/Loglem"
#define Root "..\.."

[Setup]
; Identifica l'applicazione: non cambiarlo, serve agli aggiornamenti e alla disinstallazione.
AppId={{6D0B3E5A-2C41-4C8E-9E57-4D2F7A1B93C6}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppName}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}/issues
AppUpdatesURL={#MyAppURL}/releases
VersionInfoVersion={#MyAppVersion}
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
; Un solo installatore: per tutti gli utenti (amministratore) oppure solo per l'utente corrente.
PrivilegesRequired=admin
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
LicenseFile={#Root}\LICENSE
InfoBeforeFile=beta-notice.txt
OutputDir={#Root}\target\installer
OutputBaseFilename=Loglem-Setup-{#MyAppVersion}-x64
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
ChangesEnvironment=yes
UninstallDisplayIcon={app}\loglem.exe
UninstallDisplayName={#MyAppName} {#MyAppVersion}

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
#define IslFolder AddBackslash(CompilerPath) + "Languages\"
#if FileExists(IslFolder + "Italian.isl")
Name: "italian"; MessagesFile: "compiler:Languages\Italian.isl"
#endif
#if FileExists(IslFolder + "French.isl")
Name: "french"; MessagesFile: "compiler:Languages\French.isl"
#endif
#if FileExists(IslFolder + "Spanish.isl")
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"
#endif
#if FileExists(IslFolder + "German.isl")
Name: "german"; MessagesFile: "compiler:Languages\German.isl"
#endif
#if FileExists(IslFolder + "BrazilianPortuguese.isl")
Name: "brazilianportuguese"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"
#endif

[CustomMessages]
english.AddToPath=Add Loglem to the PATH (so you can type "loglem" in any terminal)
italian.AddToPath=Aggiungi Loglem al PATH (così puoi scrivere "loglem" in qualsiasi terminale)
french.AddToPath=Ajouter Loglem au PATH (pour taper « loglem » dans n'importe quel terminal)
spanish.AddToPath=Añadir Loglem al PATH (para escribir «loglem» en cualquier terminal)
german.AddToPath=Loglem zum PATH hinzufügen (damit »loglem« in jedem Terminal funktioniert)
brazilianportuguese.AddToPath=Adicionar o Loglem ao PATH (para escrever «loglem» em qualquer terminal)
english.WebShortcut=Loglem - web page
italian.WebShortcut=Loglem - pagina web
french.WebShortcut=Loglem - page web
spanish.WebShortcut=Loglem - página web
german.WebShortcut=Loglem - Webseite
brazilianportuguese.WebShortcut=Loglem - página web

[Tasks]
Name: "addpath"; Description: "{cm:AddToPath}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "{#Root}\target\release\loglem.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#Root}\README.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#Root}\LICENSE"; DestDir: "{app}"; DestName: "LICENSE.txt"; Flags: ignoreversion

[Icons]
; Senza argomenti Loglem apre il menu nel terminale; con "serve" raccoglie e apre la pagina web.
Name: "{group}\{#MyAppName}"; Filename: "{app}\loglem.exe"; WorkingDir: "{userdocs}"
Name: "{group}\{cm:WebShortcut}"; Filename: "{app}\loglem.exe"; Parameters: "serve"; WorkingDir: "{userdocs}"
Name: "{group}\{cm:UninstallProgram,{#MyAppName}}"; Filename: "{uninstallexe}"

[Registry]
; PATH di sistema (installazione per tutti) o dell'utente (installazione solo per me).
Root: HKLM; Subkey: "SYSTEM\CurrentControlSet\Control\Session Manager\Environment"; \
    ValueType: expandsz; ValueName: "Path"; ValueData: "{olddata};{app}"; \
    Tasks: addpath; Check: IsAdminInstallMode and NeedsAddPathMachine
Root: HKCU; Subkey: "Environment"; \
    ValueType: expandsz; ValueName: "Path"; ValueData: "{olddata};{app}"; \
    Tasks: addpath; Check: (not IsAdminInstallMode) and NeedsAddPathUser

[Code]
const
  MachineEnvironment = 'SYSTEM\CurrentControlSet\Control\Session Manager\Environment';
  UserEnvironment = 'Environment';

function NeedsAddPath(Root: Integer; SubKey: string): Boolean;
var
  Current: string;
begin
  if not RegQueryStringValue(Root, SubKey, 'Path', Current) then
  begin
    Result := True;
    Exit;
  end;
  Result := Pos(';' + Uppercase(ExpandConstant('{app}')) + ';', ';' + Uppercase(Current) + ';') = 0;
end;

function NeedsAddPathMachine: Boolean;
begin
  Result := NeedsAddPath(HKLM, MachineEnvironment);
end;

function NeedsAddPathUser: Boolean;
begin
  Result := NeedsAddPath(HKCU, UserEnvironment);
end;

procedure RemoveFromPath(Root: Integer; SubKey: string);
var
  Current, Entry: string;
  P: Integer;
begin
  if not RegQueryStringValue(Root, SubKey, 'Path', Current) then
    Exit;
  Entry := ExpandConstant('{app}');
  P := Pos(';' + Uppercase(Entry) + ';', ';' + Uppercase(Current) + ';');
  if P = 0 then
    Exit;
  { Toglie la voce e un punto e virgola, senza toccare le altre. }
  Delete(Current, P, Length(Entry) + 1);
  if (Length(Current) > 0) and (Current[Length(Current)] = ';') then
    Delete(Current, Length(Current), 1);
  RegWriteExpandStringValue(Root, SubKey, 'Path', Current);
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usPostUninstall then
  begin
    if IsAdminInstallMode then
      RemoveFromPath(HKLM, MachineEnvironment)
    else
      RemoveFromPath(HKCU, UserEnvironment);
  end;
end;
