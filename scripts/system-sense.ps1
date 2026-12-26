$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Runtime.WindowsRuntime
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class MMDeviceEnumeratorCom {}

[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
  int NotImpl1();
  [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppDevice);
}

[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
  [PreserveSig] int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
}

[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int RegisterControlChangeNotify(IntPtr pNotify);
  int UnregisterControlChangeNotify(IntPtr pNotify);
  int GetChannelCount(out uint pnChannelCount);
  int SetMasterVolumeLevel(float fLevelDB, Guid pguidEventContext);
  int SetMasterVolumeLevelScalar(float fLevel, Guid pguidEventContext);
  int GetMasterVolumeLevel(out float pfLevelDB);
  int GetMasterVolumeLevelScalar(out float pfLevel);
  int SetChannelVolumeLevel(uint nChannel, float fLevelDB, Guid pguidEventContext);
  int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, Guid pguidEventContext);
  int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
  int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
  int GetMute(out bool pbMute);
}

public static class AudioMute {
  public static string Read() {
    try {
      var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorCom());
      IMMDevice device;
      int hr = enumerator.GetDefaultAudioEndpoint(0, 1, out device);
      if (hr != 0 || device == null) return "none";
      Guid iid = typeof(IAudioEndpointVolume).GUID;
      object obj;
      hr = device.Activate(ref iid, 23, IntPtr.Zero, out obj);
      if (hr != 0 || obj == null) return "none";
      var vol = (IAudioEndpointVolume)obj;
      bool muted;
      vol.GetMute(out muted);
      return muted ? "1" : "0";
    } catch {
      return "none";
    }
  }
}
"@

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq "AsTask" -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq "IAsyncOperation``1"
})[0]

function Await-WinRT($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  return $netTask.Result
}

[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime] | Out-Null
$manager = Await-WinRT ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])

function Read-Media {
  try {
    $session = $manager.GetCurrentSession()
    if ($null -eq $session) { return @{ status = "none"; track = "" } }
    $info = $session.GetPlaybackInfo()
    $status = [string]$info.PlaybackStatus
    $props = Await-WinRT ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    $title = ""
    $artist = ""
    if ($null -ne $props) {
      $title = [string]$props.Title
      $artist = [string]$props.Artist
    }
    return @{ status = $status.ToLowerInvariant(); track = ($artist + " | " + $title) }
  } catch {
    return @{ status = "none"; track = "" }
  }
}

$lastMute = ""
$lastStatus = ""
$lastTrack = ""
$seenMedia = $false

while ($true) {
  $mute = [AudioMute]::Read()
  if ($mute -ne $lastMute) {
    Write-Output ("mute " + $mute)
    [Console]::Out.Flush()
    $lastMute = $mute
  }

  $media = Read-Media
  if (-not $seenMedia) {
    $lastStatus = $media.status
    $lastTrack = $media.track
    $seenMedia = $true
    Write-Output ("media " + $media.status)
    [Console]::Out.Flush()
  } else {
    if ($media.track -ne "" -and $lastTrack -ne "" -and $media.track -ne $lastTrack) {
      Write-Output "track"
      [Console]::Out.Flush()
    }
    if ($media.status -ne $lastStatus) {
      Write-Output ("media " + $media.status)
      [Console]::Out.Flush()
    }
    $lastStatus = $media.status
    if ($media.track -ne "") { $lastTrack = $media.track }
  }

  Start-Sleep -Milliseconds 450
}
