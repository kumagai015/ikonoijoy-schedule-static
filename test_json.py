import json
data = {"name": "野口衣織",
        "birthday": "2000-04-26"
        }

with open("member_info.json", "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=4)