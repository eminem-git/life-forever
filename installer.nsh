; Enable DPI awareness for the installer UI.
ManifestDPIAware true

!include "nsDialogs.nsh"

!macro customInit
  System::Call 'USER32::SetProcessDPIAware()'
!macroend

; Keep the default install directory chosen by electron-builder.
; The previous script had corrupted text that rewrote $INSTDIR into an
; invalid path ending with "\??", which caused incomplete installs.
!macro preInit
!macroend

!macro customInstall
  ReadRegStr $0 HKLM "SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64" "Installed"
  ${If} $0 != "1"
    MessageBox MB_YESNO|MB_ICONQUESTION "检测到系统缺少 Visual C++ 运行库，这可能导致程序无法正常运行。$\n$\n是否立即下载并安装？（约 24MB）" IDYES downloadVC IDNO skipVC

    downloadVC:
      DetailPrint "正在下载 Visual C++ Redistributable..."
      SetOutPath "$TEMP"
      inetc::get /TIMEOUT=30000 /CAPTION "下载 Visual C++ 运行库" /BANNER "正在下载，请稍候..." "https://aka.ms/vs/17/release/vc_redist.x64.exe" "$TEMP\vc_redist.x64.exe" /END
      Pop $0

      ${If} $0 == "OK"
        DetailPrint "下载完成，正在安装..."
        ExecShell "runas" '"$TEMP\vc_redist.x64.exe"' "/install /quiet /norestart" SW_HIDE
        Sleep 5000
        ReadRegStr $1 HKLM "SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64" "Installed"
        ${If} $1 == "1"
          DetailPrint "Visual C++ Redistributable 安装成功"
          MessageBox MB_OK|MB_ICONINFORMATION "Visual C++ 运行库安装成功。"
        ${Else}
          MessageBox MB_OK|MB_ICONEXCLAMATION "Visual C++ 运行库安装未确认成功，你可能需要稍后手动安装。"
        ${EndIf}
        Delete "$TEMP\vc_redist.x64.exe"
      ${Else}
        MessageBox MB_OK|MB_ICONEXCLAMATION "下载失败：$0$\n$\n你可以稍后手动安装 Visual C++ Redistributable。"
      ${EndIf}
      Goto doneVC

    skipVC:
      DetailPrint "用户跳过 Visual C++ Redistributable 安装"

    doneVC:
  ${Else}
    DetailPrint "Visual C++ Redistributable 已安装"
  ${EndIf}
!macroend
