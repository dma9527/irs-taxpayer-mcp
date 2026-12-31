"""Work TY2026 state income tax cases from official state rules and print the golden fixture JSON.

Shares no code with the engine. Constants are transcribed from the cited sources; graduated
schedules are also checked against the base-tax amounts each state publishes.

    python3 scripts/golden/state_worksheet_ty2026.py > src/golden/ty2026-state-golden.json
"""
import json
import math

STATUSES = ["single", "married_filing_jointly", "married_filing_separately", "head_of_household"]
INCOMES = [0, 9000, 15000, 30000, 45000, 85000, 150000, 240000, 600000, 1500000]
# Rev. Proc. 2025-32 standard deductions, used to derive federal taxable income for ND cases.
FEDERAL_STANDARD_DEDUCTION = {"single": 16100, "married_filing_jointly": 32200, "married_filing_separately": 16100, "head_of_household": 24150}
NO_TAX = ["AK", "FL", "NH", "NV", "SD", "TN", "TX", "WA", "WY"]
# States whose 2025 forms or revenue department pages subtract federally taxable Social Security benefits.
SOCIAL_SECURITY_EXCLUDED = ["CA", "GA", "IL", "IN", "KS", "KY", "MA", "MI", "MS", "NC", "NE", "NJ", "NY", "OH", "PA", "VA"]
# Retirement distribution treatment from each state's 2025 forms or revenue department pages.
RETIREMENT = {"CA": "taxed", "IN": "taxed", "KS": "taxed", "NC": "taxed", "NE": "taxed", "OH": "taxed", "VA": "taxed",
              "IL": "excluded", "MS": "unless_early", "PA": "unless_early", "KY": 31110}
TAXABLE_RETIREMENT = 40000
TAXABLE_SOCIAL_SECURITY = 20000
# RCW 82.87.150 never lowers the Washington standard deduction ($278,000 for 2025, WA DOR).
WA_NO_TAX_LONG_TERM_GAIN = 278000
UNSUPPORTED = ["AZ", "CO"]

S, J, M, H = STATUSES


def schedule(*rows):
    """Rows of (floor, rate); returns (floor, base, rate) with base accumulated at each floor."""
    out, base = [], 0.0
    for index, (floor, rate) in enumerate(rows):
        if index:
            prev_floor, _, prev_rate = out[-1]
            base += (floor - prev_floor) * prev_rate
        out.append((floor, base, rate))
    return out


def schedule_tax(income, table):
    floor, base, rate = [row for row in table if income >= row[0]][-1]
    return base + (income - floor) * rate


def check(table, published, label):
    for floor, amount in published:
        computed = schedule_tax(floor, table)
        assert abs(computed - amount) < 0.01, f"{label} at {floor}: {computed} vs published {amount}"


# California FTB Tax News, October 2026; 1% Mental Health Services Tax above $1,000,000 (R&TC 17043).
CA = {
    S: schedule((0, .01), (11456, .02), (27157, .04), (42861, .06), (59498, .08), (75197, .093), (384109, .103), (460927, .113), (768213, .123), (1000000, .133)),
    J: schedule((0, .01), (22912, .02), (54314, .04), (85722, .06), (118996, .08), (150394, .093), (768218, .103), (921854, .113), (1000000, .123), (1536426, .133)),
    H: schedule((0, .01), (22927, .02), (54316, .04), (70018, .06), (86654, .08), (102356, .093), (522385, .103), (626864, .113), (1000000, .123), (1044771, .133)),
}
CA[M] = CA[S]
# Minnesota DOR press release, December 16, 2025.
MN = {
    S: schedule((0, .0535), (33310, .068), (109430, .0785), (203150, .0985)),
    J: schedule((0, .0535), (48700, .068), (193480, .0785), (337930, .0985)),
    H: schedule((0, .0535), (41010, .068), (164800, .0785), (270060, .0985)),
    M: schedule((0, .0535), (24350, .068), (96740, .0785), (168965, .0985)),
}
# Kansas 2026 Form K-40ES: "$1,196 plus 5.58%" over $23,000; "$2,392 plus 5.58%" over $46,000.
KS = {S: schedule((0, .052), (23000, .0558)), J: schedule((0, .052), (46000, .0558))}
KS[M] = KS[H] = KS[S]
check(KS[S], [(23000, 1196)], "KS single")
check(KS[J], [(46000, 2392)], "KS joint")
# North Dakota 2026 Form ND-1ES rate schedules.
ND = {
    S: schedule((0, 0), (49575, .0195), (250400, .025)),
    J: schedule((0, 0), (82800, .0195), (304850, .025)),
    M: schedule((0, 0), (41400, .0195), (152425, .025)),
    H: schedule((0, 0), (66400, .0195), (277600, .025)),
}
check(ND[S], [(250400, 3916.09)], "ND single")
check(ND[J], [(304850, 4329.98)], "ND joint")
check(ND[M], [(152425, 2164.99)], "ND separate")
check(ND[H], [(277600, 4118.40)], "ND head")
# Rhode Island ADV 2025-22 uniform schedule.
RI = schedule((0, .0375), (82050, .0475), (186450, .0599))
check(RI, [(82050, 3076.88), (186450, 8035.88)], "RI")
# Nebraska Rate Chronologies Rev. 2-2026 and draft 2026 Tax Calculation Schedule (HoH).
NE = {
    S: schedule((0, .0246), (4130, .0351), (24760, .0455)),
    J: schedule((0, .0246), (8250, .0351), (49530, .0455)),
    H: schedule((0, .0246), (7700, .0351), (39620, .0455)),
}
NE[M] = NE[S]
check(NE[H], [(7700, 189.42), (39620, 1309.81), (59160, 2198.88)], "NE head")
# NJ 2026 NJ-1040-ES Table A (single, MFS) and Table B (MFJ, HoH).
NJ_A = schedule((0, .014), (20000, .0175), (35000, .035), (40000, .05525), (75000, .0637), (500000, .0897), (1000000, .1075))
NJ_B = schedule((0, .014), (20000, .0175), (50000, .0245), (70000, .035), (80000, .05525), (150000, .0637), (500000, .0897), (1000000, .1075))
NJ = {S: NJ_A, M: NJ_A, J: NJ_B, H: NJ_B}
# NY DTF IT-2105-I (2026) page 10: rows of (over, published whole-dollar tax at that amount, rate).
NY = {
    S: [(0, 0, .039), (8500, 332, .044), (11700, 473, .0515), (13900, 586, .054), (80650, 4191, .059),
        (215400, 12141, .0685), (1077550, 71198, .0965), (5000000, 449714, .103), (25000000, 2509714, .109)],
    J: [(0, 0, .039), (17150, 669, .044), (23600, 953, .0515), (27900, 1174, .054), (161550, 8391, .059),
        (323200, 17928, .0685), (2155350, 143430, .0965), (5000000, 417939, .103), (25000000, 2477939, .109)],
    H: [(0, 0, .039), (12800, 499, .044), (17650, 712, .0515), (20900, 879, .054), (107650, 5564, .059),
        (269300, 15101, .0685), (1616450, 107381, .0965), (5000000, 433894, .103), (25000000, 2493894, .109)],
}
NY[M] = NY[S]
for label, rows in NY.items():
    for (floor, base, rate), (next_floor, next_base, _) in zip(rows, rows[1:]):
        assert abs(base + (next_floor - floor) * rate - next_base) <= 1, f"NY {label} base at {next_floor}"
def ny_tax(taxable, rows):
    """'If line 5 is over ... but not over': the row whose floor the amount exceeds (the first row at zero)."""
    floor, base, rate = ([row for row in rows if taxable > row[0]] or rows[:1])[-1]
    return base + (taxable - floor) * rate


# IT-2105-I (2026) worksheets 2-5 (joint), 8-10 (single, MFS), 13-15 (HoH): (taxable income over, recapture base, incremental benefit).
NY_RECAPTURE = {
    J: [(161550, 333, 807), (323200, 1140, 3071), (2155350, 4211, 60350), (5000000, 64561, 32500)],
    S: [(215400, 567, 2047), (1077550, 2614, 30172), (5000000, 32786, 32500)],
    H: [(269300, 787, 2559), (1616450, 3346, 45260), (5000000, 48606, 32500)],
}
NY_RECAPTURE[M] = NY_RECAPTURE[S]
# Each base is the benefit of the lower rates at the worksheet floor, and each increment completes it at the next floor:
# rate x floor - schedule(floor) - base, where rate is the bracket rate in force just above the floor.
for label, rows in NY_RECAPTURE.items():
    first_rate = .054 if label == J else .059
    previous_floor, previous_rate, accumulated = None, first_rate, 0
    for over, recapture_base, increment in rows:
        expected_base = previous_rate * over - ny_tax(over, NY[label]) if previous_floor is None else accumulated
        assert abs(expected_base - recapture_base) <= 1, f"NY {label} recapture base at {over}"
        rate_above = [rate for floor, _, rate in NY[label] if floor <= over][-1]
        next_floor = ([floor for floor, _, _ in NY[label] if floor > over] or [25000000])[0]
        expected_increment = rate_above * next_floor - ny_tax(next_floor, NY[label]) - recapture_base
        assert abs(expected_increment - increment) <= 1, f"NY {label} incremental benefit at {over}: {expected_increment}"
        previous_floor, accumulated = over, recapture_base + increment

# IT-201-I household credit tables 1 (single) and 2 (one person for HoH, two for joint), no dependents: (not over, credit).
NY_HOUSEHOLD_CREDIT = {
    S: [(5000, 75), (6000, 60), (7000, 50), (20000, 45), (25000, 40), (28000, 20)],
    J: [(5000, 105), (6000, 90), (7000, 80), (20000, 75), (22000, 70), (25000, 60), (28000, 45), (32000, 25)],
    H: [(5000, 90), (6000, 75), (7000, 65), (20000, 60), (22000, 60), (25000, 50), (28000, 40), (32000, 20)],
}


# Code of Virginia 58.1-320, one schedule for every status.
VA = schedule((0, .02), (3000, .03), (5000, .05), (17000, .0575))
# Massachusetts 5% plus the 4% surtax above $1,107,750 (TY2026).
MA = schedule((0, .05), (1107750, .09))


def persons(status):
    return 2 if status == J else 1


def by_status(status, single, joint, head=None, separate=None):
    return {S: single, J: joint, H: single if head is None else head, M: single if separate is None else separate}[status]


def work(state, status, income, agi=None):
    """Return (tax, adjustedIncome, worksheet lines) or raise LookupError when the path is not modeled."""
    lines = []
    if state in NO_TAX:
        return 0, income, ["No broad individual income tax"]
    if state in UNSUPPORTED:
        raise LookupError("no TY2026 profile")

    def flat(rate, deduction, label):
        taxable = max(0, income - deduction)
        lines.append(f"{label}: ({income} - {deduction}) x {rate} on {taxable}")
        return taxable * rate, taxable

    if state == "CA":
        deduction = by_status(status, 5900, 11800, head=11800)
        taxable = max(0, income - deduction)
        lines.append(f"FTB standard deduction {deduction}; Schedule {dict(single='X', married_filing_separately='X', married_filing_jointly='Y', head_of_household='Z')[status]} on {taxable}")
        # FTB Tax News 10/2026 exemption credit; 2025 Form 540 line 32 AGI limitation worksheet ($6 per exemption per step).
        exemptions = 2 if status == J else 1
        credit = 158 * exemptions
        threshold = {S: 252203, M: 252203, J: 504411, H: 378310}[status]
        step = 1250 if status == M else 2500
        federal_agi = income if agi is None else agi
        steps = max(0, math.ceil((federal_agi - threshold) / step)) if federal_agi > threshold else 0
        credit = max(0, credit - 6 * exemptions * steps)
        lines.append(f"Exemption credit {credit}")
        return max(0, schedule_tax(taxable, CA[status]) - credit), taxable, lines
    if state == "MA":
        deduction = by_status(status, 4400, 8800, head=6800)
        taxable = max(0, income - deduction)
        lines.append(f"MGL c.62 s.3 exemption {deduction}; 5% plus 4% above 1,107,750 on {taxable}")
        return schedule_tax(taxable, MA), taxable, lines
    if state == "IL":
        limit = 500000 if status == J else 250000
        deduction = 2925 * persons(status) if income <= limit else 0
        tax, taxable = flat(.0495, deduction, f"IL exemption {deduction} (limit {limit})")
        return tax, taxable, lines
    if state == "PA":
        tax, taxable = flat(.0307, 0, "PA no deduction")
        return tax, taxable, lines
    if state == "NC":
        tax, taxable = flat(.0399, by_status(status, 12750, 25500, head=19125), "NC standard deduction")
        return tax, taxable, lines
    if state == "MI":
        tax, taxable = flat(.0425, 5900 * persons(status), "MI exemption")
        return tax, taxable, lines
    if state == "IN":
        tax, taxable = flat(.0295, 1000 * persons(status), "IN exemption")
        return tax, taxable, lines
    if state == "KY":
        tax, taxable = flat(.035, 3360, "KY standard deduction")
        return tax, taxable, lines
    if state == "GA":
        tax, taxable = flat(.0499, by_status(status, 15000, 30000), "GA standard deduction")
        return tax, taxable, lines
    if state == "OH":
        per_person = 2400 if income <= 40000 else 2150 if income <= 80000 else 1900 if income < 500000 else 0
        exemption = per_person * persons(status)
        taxable = max(0, income - exemption)
        tax = 0 if taxable <= 26050 else 332 + (taxable - 26050) * .0275
        lines.append(f"ORC 5747.025 exemption {per_person} x {persons(status)}; 5747.02 $332 plus 2.75% above 26,050 on {taxable}")
        return tax, taxable, lines
    if state == "VA":
        deduction = by_status(status, 8750, 17500) + 930 * persons(status)
        taxable = max(0, income - deduction)
        lines.append(f"VA standard deduction plus $930 exemptions = {deduction}; 58.1-320 on {taxable}")
        return schedule_tax(taxable, VA), taxable, lines
    if state == "MN":
        # MN DOR Tax Year 2026 Inflation-Adjusted Amounts: 290.0123 subd. 5 first threshold $244,400 ($122,200 MFS).
        if income > (122200 if status == M else 244400):
            raise LookupError("standard deduction reduction not modeled")
        deduction = by_status(status, 15300, 30600, head=23000)
        taxable = max(0, income - deduction)
        lines.append(f"MN standard deduction {deduction}; {status} brackets on {taxable}")
        return schedule_tax(taxable, MN[status]), taxable, lines
    if state == "KS":
        # 2026 KS booklet (ip26): head of household also takes an additional $2,320 exemption.
        deduction = by_status(status, 3605, 8240, head=6180, separate=4120) + by_status(status, 9160, 18320, head=9160 + 2320)
        taxable = max(0, income - deduction)
        lines.append(f"KS standard deduction plus exemption = {deduction}; K-40ES schedule on {taxable}")
        return schedule_tax(taxable, KS[status]), taxable, lines
    if state == "ND":
        taxable = max(0, income - FEDERAL_STANDARD_DEDUCTION[status])
        lines.append(f"Federal taxable income {taxable}; ND-1ES {status} schedule")
        return schedule_tax(taxable, ND[status]), taxable, lines
    if state == "MS":
        deduction = by_status(status, 2300, 4600, head=3400) + by_status(status, 6000, 12000, head=8000)
        taxable = max(0, income - deduction)
        lines.append(f"MS standard deduction plus exemption = {deduction}; 4% above 10,000 on {taxable}")
        return max(0, taxable - 10000) * .04, taxable, lines
    if state == "RI":
        if income > 261000:
            raise LookupError("deduction phase-out not modeled")
        deduction = by_status(status, 11200, 22400, head=16800) + 5250 * persons(status)
        taxable = max(0, income - deduction)
        lines.append(f"RI standard deduction plus exemptions = {deduction}; ADV 2025-22 schedule on {taxable}")
        return schedule_tax(taxable, RI), taxable, lines
    if state == "NE":
        deduction = by_status(status, 8850, 17700, head=12950)
        taxable = max(0, income - deduction)
        gross = schedule_tax(taxable, NE[status])
        credit = 176 * persons(status)
        lines.append(f"NE standard deduction {deduction}; schedule tax {gross:.2f} less ${credit} personal credit")
        return max(0, gross - credit), taxable, lines
    if state == "NY":
        federal_agi = income if agi is None else agi
        if status == M and federal_agi <= 32000:
            raise LookupError("MFS household credit uses both spouses' AGI")
        deduction = by_status(status, 8000, 16050, head=11200)
        taxable = max(0, income - deduction)
        gross = ny_tax(taxable, NY[status])
        nyagi = income
        if nyagi > 25000000:
            gross = taxable * .109
            lines.append("NYAGI above 25,000,000: 10.9% of all taxable income")
        elif nyagi > 107650:
            # IT-2105-I (2026) worksheets 1 (joint 5.40%, taxable up to 161,550), 7 (single and MFS 5.90%,
            # up to 215,400), and 12 (HoH 5.90%, up to 269,300).
            rate, limit = {J: (.054, 161550), S: (.059, 215400), M: (.059, 215400), H: (.059, 269300)}[status]
            later = [row for row in NY_RECAPTURE[status] if taxable > row[0]]
            flat = taxable * rate
            if later:
                over, recapture_base, increment = later[-1]
                fraction = round(min(nyagi - over, 50000) / 50000, 4)
                lines.append(f"Recapture worksheet over {over}: schedule {gross:.2f} + {recapture_base} + {increment} x {fraction}")
                gross = gross + recapture_base + increment * fraction
            elif nyagi >= 157650:
                gross = flat
                lines.append(f"Recapture: NYAGI {nyagi} at or above 157,650, {rate} x {taxable}")
            else:
                fraction = round((nyagi - 107650) / 50000, 4)
                lines.append(f"Recapture: schedule {gross:.2f} plus ({flat:.2f} - {gross:.2f}) x {fraction}")
                gross = gross + (flat - gross) * fraction
        credit = next((amount for limit, amount in NY_HOUSEHOLD_CREDIT.get(status, []) if federal_agi <= limit), 0)
        lines.append(f"NY standard deduction {deduction}; IT-2105-I schedule tax {gross:.2f} less household credit {credit} (federal AGI {federal_agi})")
        return max(0, gross - credit), taxable, lines
    if state == "NJ":
        deduction = 1000 * persons(status)
        taxable = max(0, income - deduction)
        # NJ Division of Taxation: income of $10,000 or less (single, MFS) or $20,000 or less (joint, HoH) pays no tax.
        if income <= by_status(status, 10000, 20000, head=20000):
            lines.append(f"NJ income {income} at or below the filing threshold: no tax")
            return 0, taxable, lines
        lines.append(f"NJ exemption {deduction}; Table {'B' if status in (J, H) else 'A'} on {taxable}")
        return schedule_tax(taxable, NJ[status]), taxable, lines
    raise KeyError(state)


STATES = NO_TAX + ["CA", "GA", "IL", "IN", "KS", "KY", "MA", "MI", "MN", "MS", "NC", "ND", "NE", "NJ", "NY", "OH", "PA", "RI", "VA"] + UNSUPPORTED

cases = []
for state in STATES:
    for status in STATUSES:
        for income in INCOMES:
            facts = {"state": state, "status": status, "income": income}
            if state == "ND":
                facts["federalTaxableIncome"] = max(0, income - FEDERAL_STANDARD_DEDUCTION[status])
            try:
                tax, adjusted, lines = work(state, status, income)
                expected = {"tax": math.floor(tax + 0.5), "adjustedIncome": adjusted}
            except LookupError as error:
                expected, lines = {"unsupported": True}, [f"Fails closed: {error}"]
            cases.append({"name": f"{state} {status} {income}", "facts": facts, "expected": expected, "worksheet": lines})
            if state in NO_TAX or state in UNSUPPORTED or income < TAXABLE_SOCIAL_SECURITY:
                continue
            ss_facts = {**facts, "taxableSocialSecurityBenefits": TAXABLE_SOCIAL_SECURITY}
            if state not in SOCIAL_SECURITY_EXCLUDED:
                ss_expected, ss_lines = {"unsupported": True}, ["Fails closed: Social Security treatment not modeled"]
            else:
                try:
                    tax, adjusted, ss_lines = work(state, status, income - TAXABLE_SOCIAL_SECURITY, agi=income)
                    ss_expected = {"tax": math.floor(tax + 0.5), "adjustedIncome": adjusted}
                    ss_lines = [f"Subtract taxable Social Security {TAXABLE_SOCIAL_SECURITY}"] + ss_lines
                except LookupError as error:
                    ss_expected, ss_lines = {"unsupported": True}, [f"Fails closed: {error}"]
            cases.append({"name": f"{state} {status} {income} with Social Security", "facts": ss_facts,
                          "expected": ss_expected, "worksheet": ss_lines})

for state in STATES:
    if state in NO_TAX or state in UNSUPPORTED:
        continue
    for status in STATUSES:
        for income in INCOMES:
            if income < TAXABLE_RETIREMENT:
                continue
            for early in (0, 10000):
                facts = {"state": state, "status": status, "income": income,
                         "taxableRetirementDistributions": TAXABLE_RETIREMENT}
                if early:
                    facts["earlyRetirementDistributionSubjectToPenalty"] = early
                if state == "ND":
                    facts["federalTaxableIncome"] = max(0, income - FEDERAL_STANDARD_DEDUCTION[status])
                rule = RETIREMENT.get(state)
                if early and rule != "unless_early":
                    continue
                # None means the path fails closed: undeclared, early distributions, or a joint amount above one cap.
                if rule is None or (rule == "unless_early" and early) or (isinstance(rule, int) and status == J and TAXABLE_RETIREMENT > rule):
                    excluded = None
                elif rule == "taxed":
                    excluded = 0
                elif isinstance(rule, int):
                    excluded = min(TAXABLE_RETIREMENT, rule)
                else:
                    excluded = TAXABLE_RETIREMENT
                if excluded is None:
                    expected, lines = {"unsupported": True}, ["Fails closed: retirement treatment not modeled for this case"]
                else:
                    try:
                        tax, adjusted, lines = work(state, status, income - excluded, agi=income)
                        expected = {"tax": math.floor(tax + 0.5), "adjustedIncome": adjusted}
                        lines = [f"Exclude retirement {excluded}"] + lines
                    except LookupError as error:
                        expected, lines = {"unsupported": True}, [f"Fails closed: {error}"]
                suffix = f" with retirement {TAXABLE_RETIREMENT}" + (f" early {early}" if early else "")
                cases.append({"name": f"{state} {status} {income}{suffix}", "facts": facts, "expected": expected, "worksheet": lines})

# New York levels around the household credit tiers, the bracket floors, and the recapture worksheet limits.
for status in STATUSES:
    for income in [4000, 5000, 6500, 12000, 19500, 21500, 23000, 26500, 30000, 32000, 32001, 40000, 52000, 70000, 98000, 107650, 107651,
                   110000, 125000, 157649, 157650, 177600, 177601, 200000, 223400, 223401, 280500, 280501, 300000, 400000, 1100000,
                   1700000, 2200000, 3000000, 6000000, 24999999, 30000000]:
        facts = {"state": "NY", "status": status, "income": income}
        for social_security in (0, 15000):
            if social_security > income:
                continue
            case_facts = {**facts, "taxableSocialSecurityBenefits": social_security} if social_security else facts
            try:
                tax, adjusted, lines = work("NY", status, income - social_security, agi=income)
                expected = {"tax": math.floor(tax + 0.5), "adjustedIncome": adjusted}
            except LookupError as error:
                expected, lines = {"unsupported": True}, [f"Fails closed: {error}"]
            suffix = f" with Social Security {social_security}" if social_security else ""
            cases.append({"name": f"NY extra {status} {income}{suffix}", "facts": case_facts, "expected": expected, "worksheet": lines})

for gain, expected in [(WA_NO_TAX_LONG_TERM_GAIN, {"tax": 0, "adjustedIncome": 400000}), (WA_NO_TAX_LONG_TERM_GAIN + 1, {"unsupported": True})]:
    cases.append({"name": f"WA single 400000 with long-term gain {gain}",
                  "facts": {"state": "WA", "status": "single", "income": 400000, "netLongTermCapitalGain": gain},
                  "expected": expected, "worksheet": ["Washington capital gains excise boundary"]})

print(json.dumps({"taxYear": 2026, "cases": cases}, indent=1))
