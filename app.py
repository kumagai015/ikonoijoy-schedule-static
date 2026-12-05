from flask import Flask, render_template, request
from get_schedule import get_schedule
from datetime import date as dt
import json

app = Flask(__name__)
app.json.ensure_ascii = False

@app.route("/")
def schedule():
    today = dt.today()

    year = request.args.get("year", today.year, type=int)
    month = request.args.get("month", today.month, type=int)

    if month == 1:
        prev_year = year -1
        prev_month = 12
    else:
        prev_year = year
        prev_month = month - 1

    if month == 12:
        next_year = year + 1
        next_month = 1
    else:
        next_year = year
        next_month = month + 1

    equal = get_schedule(year, month, "equal")
    not_equal = get_schedule(year, month, "not_equal")
    nearly_equal = get_schedule(year, month, "nearly_equal")

    merged_schedules = {}

    for schedule in equal:
        day = schedule["date"]
        merged_schedules[day] = schedule

    for schedule in not_equal:
        day = schedule["date"]
        merged_schedules[day]["events"].extend(schedule["events"])

    for schedule in nearly_equal:
        day = schedule["date"]
        merged_schedules[day]["events"].extend(schedule["events"])

    return render_template("schedule.html", 
                           schedules=merged_schedules,
                           prev_year=prev_year, prev_month=prev_month,
                           next_year=next_year, next_month=next_month)

if __name__ == "__main__":
    app.run(debug=True)