# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Tim Samshuijzen
#
# to-f4.ps1 - sends a MIDI control to the program on the F4, which reads it with f4_control_in(). For Windows.
#
#   .\to-f4.ps1 20 2      control 20 gets the value 2
param(
  [Parameter(Mandatory)] [ValidateRange(0, 127)] [int] $Control,
  [Parameter(Mandatory)] [ValidateRange(0, 127)] [int] $Value
)
$ErrorActionPreference = 'Stop'

Add-Type -Namespace F4 -Name Midi -MemberDefinition @'
[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
public struct Caps {
  public ushort Maker, Product; public uint Version;
  [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Name;
  public ushort Technology, Voices, Notes, Channels; public uint Support;
}
[DllImport("winmm.dll")] public static extern int midiOutGetNumDevs();
[DllImport("winmm.dll", CharSet = CharSet.Unicode)] public static extern int midiOutGetDevCapsW(IntPtr device, out Caps caps, int size);
[DllImport("winmm.dll")] public static extern int midiOutOpen(out IntPtr handle, int device, IntPtr callback, IntPtr instance, int flags);
[DllImport("winmm.dll")] public static extern int midiOutShortMsg(IntPtr handle, int message);
[DllImport("winmm.dll")] public static extern int midiOutClose(IntPtr handle);
'@

$device = -1
for ($i = 0; $i -lt [F4.Midi]::midiOutGetNumDevs(); $i++) {
  $caps = New-Object F4.Midi+Caps
  $null = [F4.Midi]::midiOutGetDevCapsW([IntPtr] $i, [ref] $caps, [Runtime.InteropServices.Marshal]::SizeOf($caps))
  if ($caps.Name -like '*Keychron F4 Studio*') { $device = $i }
}
if ($device -lt 0) { throw 'No F4 with the Studio firmware found.' }

$handle = [IntPtr]::Zero
$answer = [F4.Midi]::midiOutOpen([ref] $handle, $device, [IntPtr]::Zero, [IntPtr]::Zero, 0)
if ($answer) { throw "Windows cannot open the F4 (error $answer). Does another program use its MIDI?" }
$answer = [F4.Midi]::midiOutShortMsg($handle, 0xB0 -bor $Control -shl 8 -bor $Value -shl 16)
$null = [F4.Midi]::midiOutClose($handle)
if ($answer) { throw "Windows cannot send to the F4 (error $answer)." }
