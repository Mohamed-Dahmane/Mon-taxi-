#!/usr/bin/env bash
set -euo pipefail
test_package=be.montaxi.transportreceipttest
adb install transport-receipt-test.apk
adb shell am start -n "$test_package/be.montaxi.gestion.TransportReceiptTest"
for i in $(seq 1 30); do adb shell run-as "$test_package" test -s files/ready && break; sleep 1; done
if ! adb shell run-as "$test_package" test -s files/ready; then adb logcat -d -s AndroidRuntime; exit 1; fi
mkdir -p receipt-evidence
for name in cash card corrected modern-cash modern-card modern-corrected numbered-cash numbered-card numbered-corrected; do
 for ext in pdf png; do
  adb exec-out run-as "$test_package" cat "files/$name.$ext" > "receipt-evidence/$name.$ext"
 done
done
python3 tests/native/verify-transport-receipt.py receipt-evidence
