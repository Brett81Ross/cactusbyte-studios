set -eu
export FIRESTORE_EMULATOR_HOST=127.0.0.1:8187
java -jar /tmp/db19.jar --host 127.0.0.1 --port 8187 --rules firestore.rules >/tmp/firestore19.log 2>&1 & pid=$!
trap 'kill $pid' EXIT
for i in {1..60}; do grep -q 'Dev App Server is now running' /tmp/firestore19.log && break; sleep .25; done
rc=0
for file in tests/slb103/firestore-emulator.cjs scripts/transactions17.mjs scripts/connection18.mjs;do
 echo "node $file"
 timeout 95 node "$file" && echo "pass $file" || { echo "fail $file $?"; rc=1; }
done
exit $rc
