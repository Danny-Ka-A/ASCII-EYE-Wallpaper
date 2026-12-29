#!/bin/bash
set -u

last_mute=""
last_status=""
last_track=""
seen=0

read_mute() {
  osascript -e 'output muted of (get volume settings)' 2>/dev/null || echo "false"
}

read_media() {
  osascript <<'EOF' 2>/dev/null || echo "none|"
tell application "System Events"
  set musicOn to exists process "Music"
  set spotifyOn to exists process "Spotify"
end tell
set chosenStatus to "none"
set chosenTrack to ""
if musicOn then
  tell application "Music"
    set chosenStatus to (player state as string)
    if player state is not stopped then
      set chosenTrack to (artist of current track) & " | " & (name of current track)
    end if
  end tell
end if
if spotifyOn then
  tell application "Spotify"
    set spotStatus to (player state as string)
    if spotStatus is "playing" or chosenStatus is "none" or chosenStatus is "stopped" then
      set chosenStatus to spotStatus
      if player state is not stopped then
        set chosenTrack to (artist of current track) & " | " & (name of current track)
      end if
    end if
  end tell
end if
return chosenStatus & linefeed & chosenTrack
EOF
}

while true; do
  mute_raw="$(read_mute)"
  if [ "$mute_raw" = "true" ]; then mute="1"; else mute="0"; fi
  if [ "$mute" != "$last_mute" ]; then
    if [ "$mute" = "1" ]; then
      echo "mute 1"
    fi
    last_mute="$mute"
  fi

  media="$(read_media)"
  status="$(printf "%s\n" "$media" | sed -n "1p" | tr "[:upper:]" "[:lower:]")"
  track="$(printf "%s\n" "$media" | sed -n "2p")"
  if [ -z "$status" ]; then status="none"; fi

  if [ "$seen" -eq 0 ]; then
    last_status="$status"
    last_track="$track"
    seen=1
    echo "media $status"
  else
    if [ -n "$track" ] && [ -n "$last_track" ] && [ "$track" != "$last_track" ]; then
      echo "track"
    fi
    if [ "$status" != "$last_status" ]; then
      echo "media $status"
    fi
    last_status="$status"
    if [ -n "$track" ]; then last_track="$track"; fi
  fi

  sleep 0.45
done
