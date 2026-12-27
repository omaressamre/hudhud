; Hudhud-Setup.exe — the Windows installer with a window (Inno Setup 6).
; It unpacks the same files as the zip into a temporary folder and runs install.ps1 hidden, showing
; its progress (install.ps1 -StatusFile). Per-user, no admin rights, Arabic or English.
;   iscc /DAppVersion=0.16.0 /DSrc=<folder with hudhud-helper.exe, install.ps1, uninstall.ps1, setup.html, extension\> hudhud.iss

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef Src
  #define Src "..\..\dist\win"
#endif

[Setup]
AppId={{37C32B89-7ACE-4EE0-A591-FB027019E861}
AppName=Hudhud
AppVersion={#AppVersion}
AppVerName=Hudhud {#AppVersion}
AppPublisher=Hudhud
AppPublisherURL=https://omaressamre.github.io/hudhud/
AppSupportURL=https://github.com/omaressamre/hudhud/issues
DefaultDirName={localappdata}\Hudhud
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
PrivilegesRequired=lowest
OutputBaseFilename=Hudhud-Setup
OutputDir=.
SetupIconFile=hudhud.ico
UninstallDisplayIcon={app}\hudhud.ico
UninstallDisplayName=Hudhud
WizardStyle=modern
WizardImageFile=wizard-100.bmp,wizard-200.bmp
WizardSmallImageFile=small-100.bmp,small-200.bmp
Compression=lzma2/max
SolidCompression=yes
ShowLanguageDialog=auto
LanguageDetectionMethod=uilanguage
CloseApplications=no
ArchitecturesAllowed=x64compatible
VersionInfoVersion={#AppVersion}

[Languages]
Name: "arabic"; MessagesFile: "compiler:Languages\Arabic.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Files]
Source: "{#Src}\hudhud-helper.exe"; DestDir: "{tmp}\pkg"; Flags: ignoreversion
Source: "{#Src}\install.ps1"; DestDir: "{tmp}\pkg"; Flags: ignoreversion
Source: "{#Src}\setup.html"; DestDir: "{tmp}\pkg"; Flags: ignoreversion skipifsourcedoesntexist
Source: "{#Src}\extension\*"; DestDir: "{tmp}\pkg\extension"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "run.ps1"; DestDir: "{tmp}\pkg"; Flags: ignoreversion
Source: "{#Src}\uninstall.ps1"; DestDir: "{app}"; Flags: ignoreversion
Source: "hudhud.ico"; DestDir: "{app}"; Flags: ignoreversion

[Run]
Filename: "{app}\setup.html"; Description: "{cm:OpenGuide}"; Flags: shellexec postinstall nowait skipifsilent; Check: NeedGuide

[UninstallRun]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{app}\uninstall.ps1"""; Flags: runhidden waituntilterminated; RunOnceId: "HudhudUninstall"

[UninstallDelete]
Type: filesandordirs; Name: "{app}"

[CustomMessages]
arabic.Welcome=هدهد بيحمّل الفيديوهات من أي صفحة بضغطة. البرنامج ده بيسطّب المساعد اللي بيخلي يوتيوب والقص وMP3 يشتغلوا، ومعاه الإضافة.%n%nمش محتاج صلاحيات Admin، وبياخد دقيقة أو اتنين حسب النت.
english.Welcome=Hudhud saves videos from any page in one click. This sets up its helper (for YouTube, clips and MP3) and the extension.%n%nNo admin rights needed. It takes a minute or two, depending on your connection.
arabic.ToolsTitle=بنجهّز هدهد
english.ToolsTitle=Setting up Hudhud
arabic.ToolsSub=بنحمّل الأدوات اللي المساعد محتاجها، كل أداة بتتأكد إنها سليمة قبل ما تتسطّب.
english.ToolsSub=Downloading the tools the helper needs; each one is checked before it's installed.
arabic.step_=بنبدأ…
english.step_=Starting…
arabic.step_helper=بنسطّب المساعد
english.step_helper=Installing the helper
arabic.step_ytdlp=بنحمّل yt-dlp
english.step_ytdlp=Downloading yt-dlp
arabic.step_ffmpeg=بنحمّل ffmpeg (أكبر تحميل، مرة واحدة بس)
english.step_ffmpeg=Downloading ffmpeg (the biggest download, one time only)
arabic.step_deno=بنحمّل Deno (مرة واحدة بس)
english.step_deno=Downloading Deno (one time only)
arabic.step_extension=بنحط إضافة هدهد في مكانها
english.step_extension=Putting the Hudhud extension in place
arabic.step_register=بنعرّف المتصفحات على المساعد
english.step_register=Connecting the helper to your browsers
arabic.Left=فاضل %1
english.Left=%1 left
arabic.Failed=التسطيب ماكملش:%n%n%1%n%nاتأكد من النت أو برنامج الحماية، ودوس «إعادة المحاولة». التحميل هيكمّل من مكان ما وقف.
english.Failed=Setup didn't finish:%n%n%1%n%nCheck your connection or antivirus and press Retry. Downloads continue where they stopped.
arabic.FailedFinish=التسطيب ماكملش. شغّل Hudhud-Setup تاني، والتحميل هيكمّل من مكان ما وقف.
english.FailedFinish=Setup didn't finish. Run Hudhud-Setup again; downloads continue where they stopped.
arabic.DoneStore=خلصنا! هدهد اللي من متجر Edge هيلاقي المساعد لوحده. لو لسه بيقول إنه مش لاقيه، اقفل Edge وافتحه تاني.
english.DoneStore=Done! Hudhud from the Edge store will find the helper by itself. If it still says it can't, close Edge and open it again.
arabic.DoneFirst=خلصنا! فاضل خطوة واحدة: نضيف الإضافة للمتصفح. الدليل هيفتحلك بالخطوات، ومكان الفولدر اتنسخ خلاص.
english.DoneFirst=Done! One last step: add the extension to your browser. The guide opens with the steps, and the folder's place is already copied.
arabic.DoneUpdate=خلصنا! هدهد اتحدّث. لو مفتوح، اعمله Reload من صفحة الإضافات.
english.DoneUpdate=Done! Hudhud was updated. If it's open, reload it from the extensions page.
arabic.OpenGuide=افتح دليل إضافة هدهد للمتصفح
english.OpenGuide=Open the guide to add Hudhud to your browser

[Code]
var
  ToolsPage: TOutputProgressWizardPage;
  Failed, FirstExt, FromStore: Boolean;

function NeedGuide: Boolean;
begin
  Result := (not Failed) and FirstExt and (not FromStore);
end;

{ the value of "key=" in the status file's key=value lines }
function Kv(const Text, Key: String): String;
var
  S: String;
  P: Integer;
begin
  Result := '';
  S := #10 + Text + #13#10;
  P := Pos(#10 + Key + '=', S);
  if P = 0 then Exit;
  S := Copy(S, P + Length(Key) + 2, MaxInt);
  P := Pos(#10, S);
  if P > 0 then S := Copy(S, 1, P - 1);
  Result := Trim(S);
end;

function Mb(const Bytes: String): String;
var
  N: Int64;
begin
  N := StrToInt64Def(Bytes, 0);
  Result := Format('%.1f MB', [N / 1048576.0]);
end;

{ runs install.ps1 (hidden) and shows its progress; True when it finished well }
function RunTools(var Err: String): Boolean;
var
  StatusFile, Text, State, Id, Detail: String;
  A: AnsiString;
  Code, Step, Steps, Pct, Overall: Integer;
begin
  Result := False;
  StatusFile := ExpandConstant('{tmp}\status.txt');
  DeleteFile(StatusFile);
  DeleteFile(StatusFile + '.exit');
  if not Exec('powershell.exe', '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + ExpandConstant('{tmp}\pkg\run.ps1') + '" -StatusFile "' + StatusFile + '"',
      ExpandConstant('{tmp}\pkg'), SW_HIDE, ewNoWait, Code) then
  begin
    Err := SysErrorMessage(Code);
    Exit;
  end;
  State := 'running';
  while True do
  begin
    if LoadStringFromFile(StatusFile, A) then
    begin
      Text := String(A);
      State := Kv(Text, 'state');
      Id := Kv(Text, 'id');
      Step := StrToIntDef(Kv(Text, 'step'), 0);
      Steps := StrToIntDef(Kv(Text, 'steps'), 6);
      Pct := StrToIntDef(Kv(Text, 'pct'), -1);
      Detail := '';
      if Pct >= 0 then
      begin
        Detail := IntToStr(Pct) + '%   ' + Mb(Kv(Text, 'done')) + ' / ' + Mb(Kv(Text, 'total'));
        if Kv(Text, 'eta') <> '' then Detail := Detail + '   ' + FmtMessage(CustomMessage('Left'), [Kv(Text, 'eta')]);
      end;
      ToolsPage.SetText(CustomMessage('step_' + Id), Detail);
      if Pct < 0 then Pct := 0;
      if Step < 1 then Step := 1;
      Overall := (Step - 1) * 100 + Pct;
      ToolsPage.SetProgress(Overall, Steps * 100);
    end
    else
      ToolsPage.SetProgress(ToolsPage.ProgressBar.Position, ToolsPage.ProgressBar.Max);
    if (State = 'done') or (State = 'error') or FileExists(StatusFile + '.exit') then Break;
    Sleep(150);
  end;
  { the last word: what the status file says once the script has ended }
  Sleep(200);
  if LoadStringFromFile(StatusFile, A) then Text := String(A) else Text := '';
  State := Kv(Text, 'state');
  if State = 'done' then
  begin
    FirstExt := Kv(Text, 'firstExt') = '1';
    FromStore := Kv(Text, 'store') = '1';
    Result := True;
  end
  else
  begin
    Err := Kv(Text, 'error');
    if Err = '' then Err := 'install.ps1 stopped';
  end;
end;

procedure InitializeWizard;
begin
  WizardForm.WelcomeLabel2.Caption := CustomMessage('Welcome');
  ToolsPage := CreateOutputProgressPage(CustomMessage('ToolsTitle'), CustomMessage('ToolsSub'));
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  Err: String;
  Tries: Integer;
begin
  if CurStep <> ssPostInstall then Exit;
  Tries := 0;
  ToolsPage.Show;
  try
    while True do
    begin
      Tries := Tries + 1;
      if RunTools(Err) then Break;
      Log('Hudhud setup: ' + Err);
      if WizardSilent and (Tries >= 2) then begin Failed := True; Break; end;
      if SuppressibleMsgBox(FmtMessage(CustomMessage('Failed'), [Err]), mbError, MB_RETRYCANCEL, IDCANCEL) <> IDRETRY then
      begin
        Failed := True;
        Break;
      end;
    end;
  finally
    ToolsPage.Hide;
  end;
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if CurPageID <> wpFinished then Exit;
  if Failed then WizardForm.FinishedLabel.Caption := CustomMessage('FailedFinish')
  else if FromStore then WizardForm.FinishedLabel.Caption := CustomMessage('DoneStore')
  else if FirstExt then WizardForm.FinishedLabel.Caption := CustomMessage('DoneFirst')
  else WizardForm.FinishedLabel.Caption := CustomMessage('DoneUpdate');
end;

{ a silent install that couldn't finish says so to whoever started it (CI, scripts) }
function GetCustomSetupExitCode: Integer;
begin
  if Failed then Result := 1 else Result := 0;
end;
