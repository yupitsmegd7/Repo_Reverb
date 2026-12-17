# Optional Windows speech adapter. Isolate the current directory per render job.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$voice = [System.Speech.Synthesis.SpeechSynthesizer]::new()
$source = [IO.File]::ReadAllText((Join-Path (Get-Location) 'speech.txt'))
$id = "RepoReverb-$([guid]::NewGuid())"
try {
    $voice.SetOutputToWaveFile((Join-Path (Get-Location) 'speech.wav'))
    Register-ObjectEvent -InputObject $voice -EventName SpeakProgress -SourceIdentifier $id | Out-Null
    $voice.Speak($source)
    $points = @(Get-Event -SourceIdentifier $id | ForEach-Object {
        $e = $_.SourceEventArgs
        [PSCustomObject]@{word=$e.Text;charStart=$e.CharacterPosition;length=$e.CharacterCount;audioMs=$e.AudioPosition.TotalMilliseconds}
    })
    ConvertTo-Json -InputObject $points | Set-Content 'words.json' -Encoding UTF8
} finally {
    Unregister-Event -SourceIdentifier $id -ErrorAction SilentlyContinue
    $voice.Dispose()
}
