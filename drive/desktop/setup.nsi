; makensis setup.nsi        after `node build.mjs win32`: one file to double-click, dist/Sydney-Drive-Setup.exe. No questions, no administrator, a shortcut on the desktop, and the game starts
Target amd64-unicode
Name "Sydney Drive"
Icon "icon.ico"
OutFile "dist/Sydney-Drive-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\Sydney Drive"
RequestExecutionLevel user
SetCompressor lzma                                           ; six minutes; zlib takes one but the file is 10% bigger
ShowInstDetails nevershow
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles
!define REG "Software\Microsoft\Windows\CurrentVersion\Uninstall\SydneyDrive"

Section
  nsExec::Exec 'taskkill /F /IM "Sydney Drive.exe"'       ; a copy that hangs would hold on to the old files
  Pop $0
  IfFileExists "$INSTDIR\Sydney Drive.exe" 0 +2           ; only ever clear a folder that holds this game
  RMDir /r "$INSTDIR"
  SetOutPath "$INSTDIR"
  File /r "dist/Sydney Drive-win32-x64/*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortCut "$DESKTOP\Sydney Drive.lnk" "$INSTDIR\Sydney Drive.exe"
  CreateShortCut "$SMPROGRAMS\Sydney Drive.lnk" "$INSTDIR\Sydney Drive.exe"
  WriteRegStr HKCU "${REG}" "DisplayName" "Sydney Drive"
  WriteRegStr HKCU "${REG}" "DisplayIcon" "$INSTDIR\Sydney Drive.exe"
  WriteRegStr HKCU "${REG}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Function .onInstSuccess
  IfSilent +2
  Exec '"$INSTDIR\Sydney Drive.exe"'
FunctionEnd

Section Uninstall
  IfFileExists "$INSTDIR\Sydney Drive.exe" 0 +2
  RMDir /r "$INSTDIR"
  Delete "$DESKTOP\Sydney Drive.lnk"
  Delete "$SMPROGRAMS\Sydney Drive.lnk"
  DeleteRegKey HKCU "${REG}"
SectionEnd
