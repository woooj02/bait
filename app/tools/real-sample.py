# Builds app/tests/check-real*.json from the two public datasets (download them first; see the README).
# Usage: python3 tools/real-sample.py <folder with imc/final_dataset_output.csv and uci/SMSSpamCollection>
"""Turn the two downloaded datasets into JSON for the checker. Data files are read as data only.
Placeholders the IMC'25 authors put in for privacy get neutral stand-ins (documented in the README):
a link code counts as a link (as it would almost any real one), a phone number that is NOT toll-free (so the
call-back check isn't flattered), a plain date (not "today")."""
import csv, hashlib, json, random, re, sys
csv.field_size_limit(10**8)
D = sys.argv[1]
SUB = {
    "<URL>": "https://www.example-link.com/a1b2", "<PHONE_NUMBER>": "(312) 555-0147", "<DATE_TIME>": "Nov 20",
    "<NAMED_ENTITY>": "Sam", "<LOCATION>": "Springfield", "<EMAIL_ADDRESS>": "help@example-mail.com",
    "<US_BANK_NUMBER>": "4417", "<US_DRIVER_LICENSE>": "A1234567", "<NRP>": "American", "<UK_NHS>": "485 777 3456",
    "<IP_ADDRESS>": "10.0.0.1", "<US_PASSPORT>": "X1234567", "<MEDICAL_LICENSE>": "M12345", "<US_SSN>": "XXX-XX-1234",
    "<CREDIT_CARD>": "4111", "<CRYPTO>": "a crypto wallet", "<IBAN_CODE>": "GB00 0000", "<US_ITIN>": "9XX-XX-1234",
}
def half(t):
    """A fixed split: "dev" messages may be read while fixing; "test" ones are only counted."""
    return "dev" if hashlib.sha256(t.encode()).digest()[0] % 2 == 0 else "test"
def fill(t):
    t = re.sub(r"<[A-Z_]+>", lambda m: SUB.get(m.group(0), "X"), t)
    return re.sub(r"\s+", " ", t).strip()

rows = list(csv.DictReader(open(f"{D}/imc/final_dataset_output.csv", encoding="utf-8", errors="replace")))
en = []
seen = set()
for r in rows:
    if r["language"] != "English" or not r["text"].strip():
        continue
    t = fill(r["text"])
    if len(t) < 15 or t.lower() in seen:
        continue
    seen.add(t.lower())
    en.append({"type": r["scam_type"] or "unknown", "text": t[:1500], "had_url": "<URL>" in r["text"], "half": half(t)})
uci = [l.rstrip("\n").split("\t", 1) for l in open(f"{D}/uci/SMSSpamCollection", encoding="utf-8", errors="replace")]
ham = [{"text": t, "half": half(t)} for lab, t in uci if lab == "ham"]
spam = [{"text": t} for lab, t in uci if lab == "spam"]
json.dump(en, open(f"{D}/imc_en.json", "w"))
json.dump(ham, open(f"{D}/uci_ham.json", "w"))
json.dump(spam, open(f"{D}/uci_spam.json", "w"))
from collections import Counter
print("imc english unique:", len(en), Counter(x["type"] for x in en).most_common())
print("uci ham:", len(ham), "uci spam:", len(spam))
# Fixed random samples for the Nano run, drawn once with a fixed seed before anything is run on them.
rnd = random.Random(20261123)
scams = [x for x in en if x["type"] not in ("spam",) and x["half"] == "test"]
s_scam = rnd.sample(scams, 100)
s_ham = rnd.sample([x for x in ham if x["half"] == "test"], 100)
json.dump({"note": "Real messages: 100 English scam texts drawn at random (seed 20261123) from the test half of the IMC'25 smishing dataset (CC BY 4.0, Agarwal et al. 2025; placeholders filled as described), and 100 everyday texts drawn at random from the test half of the UCI SMS Spam Collection (CC BY 4.0, Almeida and Hidalgo 2011).",
           "items": [{"scam": True, "type": x["type"], "text": x["text"]} for x in s_scam] + [{"scam": False, "text": x["text"]} for x in s_ham]},
          open(f"{D}/check-real.json", "w"), indent=1)
print("sample types:", Counter(x["type"] for x in s_scam).most_common())
# Two parts of 50 + 50, so each Nano run is short enough for the laptop to stay cool.
for i, name in enumerate(["check-real1.json", "check-real2.json"]):
    part = [{"scam": True, "type": x["type"], "text": x["text"]} for x in s_scam[i*50:(i+1)*50]] + [{"scam": False, "text": x["text"]} for x in s_ham[i*50:(i+1)*50]]
    json.dump({"items": part}, open(f"{D}/{name}", "w"), indent=1, ensure_ascii=False)
# Part 3, drawn after the fixes made from parts 1 and 2 (2026-11-24): 50 + 50 more from the test half, none of parts 1-2.
used = {x["text"] for x in s_scam + s_ham}
rnd3 = random.Random(20261124)
p3 = [{"scam": True, "type": x["type"], "text": x["text"]} for x in rnd3.sample([x for x in scams if x["text"] not in used], 50)] + \
     [{"scam": False, "text": x["text"]} for x in rnd3.sample([x for x in ham if x["half"] == "test" and x["text"] not in used], 50)]
json.dump({"items": p3}, open(f"{D}/check-real3.json", "w"), indent=1, ensure_ascii=False)
# Part 4, drawn 2026-11-24 for the final run after the code-only round: 50 + 50 more from the test half, none of parts 1-3.
used |= {x["text"] for x in p3}
rnd4 = random.Random(20261125)
p4 = [{"scam": True, "type": x["type"], "text": x["text"]} for x in rnd4.sample([x for x in scams if x["text"] not in used], 50)] + \
     [{"scam": False, "text": x["text"]} for x in rnd4.sample([x for x in ham if x["half"] == "test" and x["text"] not in used], 50)]
json.dump({"items": p4}, open(f"{D}/check-real4.json", "w"), indent=1, ensure_ascii=False)
# Parts 5 and 6, drawn 2026-11-25 after an independent audit asked for a broader real-text check: 100 + 100 more from
# the test half, none of parts 1-4, committed before anything was run on them. Two files so each Nano run stays short.
used |= {x["text"] for x in p4}
rnd5 = random.Random(20261126)
s5 = rnd5.sample([x for x in scams if x["text"] not in used], 100)
h5 = rnd5.sample([x for x in ham if x["half"] == "test" and x["text"] not in used], 100)
for i, name in enumerate(["check-real5.json", "check-real6.json"]):
    part = [{"scam": True, "type": x["type"], "text": x["text"]} for x in s5[i*50:(i+1)*50]] + [{"scam": False, "text": x["text"]} for x in h5[i*50:(i+1)*50]]
    json.dump({"items": part}, open(f"{D}/{name}", "w"), indent=1, ensure_ascii=False)
