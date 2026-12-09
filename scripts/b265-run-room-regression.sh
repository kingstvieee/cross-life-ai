#!/bin/bash
cd /tmp/pp
EV=/home/claude/work01/evidence/b265_regression; mkdir -p $EV/logs
: > $EV/progress.txt
run(){ r=$1; s=$(date +%s); OUT=$EV/$r BASE=http://127.0.0.1:8011 timeout 900 node exact_rooms_e2e.mjs $r > $EV/logs/$r.log 2>&1; e=$?
  python3 /home/claude/work01/tools/check_exact_rooms.py $EV/$r/EXACT_ROOMS_RAW.json $EV/$r/CHECK.json "$(cat /home/claude/work01/b259/masters_b260.json)" > $EV/logs/$r.check.log 2>&1; c=$?
  echo "$r e2e_exit=$e check_exit=$c secs=$(( $(date +%s)-s ))" >> $EV/progress.txt; }
for pair in "diggitstaar home" "creativity wellbeing" "relationships relationships-singles" "events style" "staarverse staarsonic"; do
  set -- $pair; run $1 & run $2 & wait
done
echo ALLDONE >> $EV/progress.txt
