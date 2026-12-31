"""Re-read each official state source and confirm every TY2026 constant appears in it.

Needs network access and pypdf: python3 scripts/sources/check_state_sources.py
"""
import html
import logging
import os
import re
import subprocess
import warnings

warnings.filterwarnings("ignore")
logging.disable(logging.CRITICAL)
from pypdf import PdfReader

UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"


def fetch(url, path, layout=False):
    """Return the page text, or None when the site refuses the request (HTTP error or bot challenge)."""
    if url.startswith("file://"):
        # Copies of sites that block automated requests, saved by hand under .kiro/scratch (gitignored).
        local = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", url[len("file://"):])
        if not os.path.exists(local):
            return None
        subprocess.run(["cp", local, path], check=True)
    else:
        status = subprocess.run(["curl", "-sSL", "-A", UA, "--max-time", "90", "-o", path, "-w", "%{http_code}", url],
                                check=True, capture_output=True, text=True).stdout
        if status != "200":
            return None
    with open(path, "rb") as handle:
        head = handle.read(5)
    if head.startswith(b"%PDF"):
        reader = PdfReader(path, strict=False)
        if reader.is_encrypted:
            reader.decrypt("")
        text = " ".join((page.extract_text(extraction_mode="layout") if layout else page.extract_text()) or "" for page in reader.pages)
    else:
        raw = open(path, errors="ignore").read()
        if "<title>Just a moment...</title>" in raw:
            return None
        raw = re.sub(r"<script\b.*?</script\s*[^>]*>|<style\b.*?</style\s*[^>]*>", " ", raw, flags=re.S | re.I)
        text = html.unescape(re.sub(r"<[^>]+>", " ", raw))
    return re.sub(r"\s+", " ", text).replace(" ,", ",")


SOURCES = {
    "PA-ISO": ("https://pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/papersonalincometaxguide/documents/pitguide_grosscompensation.pdf",
           ["Federal Statutory Stock Option Also Called Incentive Stock Option", "The value of the option less any amount paid for the option will be taxed as compensation"]),
    "NJ-age-blind-dependents": ("https://www.nj.gov/treasury/taxation/pdf/current/1040i.pdf",
           ["2026 Form NJ-1040", "Line 7 – Senior 65+ You can claim a $1,000 exemption", "Line 8 – Blind or Disabled You can claim a $1,000 exemption",
            "Line 10 – Qualified Dependent Children You can claim a $1,500 exemption", "Line 11 – Other Dependents You can claim a $1,500 exemption"]),
    "IL-age-blind": ("https://tax.illinois.gov/content/dam/soi/en/web/tax/forms/incometax/documents/currentyear/individual/il-1040-instr.pdf",
           ["were 65 or older, check the appropriate box(es). Multiply the number of boxes checked by $1,000",
            "were legally blind, check the appropriate box(es). Multiply the number of boxes checked by $1,000",
            "federal AGI is greater than $250,000, you are not entitled to an exemption allowance"]),
    "VA-age-blind-dependents": ("https://law.lis.virginia.gov/vacode/title58.1/chapter3/section58.1-322.03/",
           ["A deduction in the amount of $930 for each personal exemption allowable to the taxpayer for federal income tax purposes",
            "Each blind or aged taxpayer as defined under § 63(f) of the Internal Revenue Code shall be entitled to an additional personal exemption in the amount of $800"]),
    "VA-760": ("https://www.tax.virginia.gov/sites/default/files/vatax-pdf/2025-760-instructions.pdf",
           ["Multiply the sum of exemptions claimed for “65 or older” and “Blind” by $800"]),
    "MA-age-blind-dependents": ("https://malegislature.gov/Laws/GeneralLaws/PartI/TitleIX/Chapter62/Section3",
           ["an additional exemption of two thousand two hundred dollars for each spouse who was totally blind",
            "an additional exemption of seven hundred dollars for each spouse who had attained the age of sixty-five",
            "An exemption of one thousand dollars for each individual who qualifies for exemption as a dependent"]),
    "MN-dependents": ("https://www.revenue.state.mn.us/press-release/2025-12-16/minnesota-income-tax-brackets-standard-deduction-and-dependent-exemption",
           ["Dependent exemption - $5,300"]),
    "MN-dependent-limit": ("https://www.revisor.mn.gov/statutes/cite/290.0121",
           ["$291,950 for a joint return or a surviving spouse", "$243,300 for a head of a household", "$194,650 for an individual who is not married"]),
    "KS-2026-booklet": ("https://www.ksrevenue.gov/pdf/ip26.pdf",
           ["in tax year 2026", "the exemption allowance is $18,320", "the exemption allowance is $9,160", "A personal exemption of $2,320 for each dependent",
            "If your filing status is Head of Household, you are allowed an additional exemption of $2,320",
            "Single 1 $ 4,455 2 $ 5,305 Married Filing Joint 1 $ 8,940 2 $ 9,640 3 $10,340 4 $11,040 Married Filing Separate 1 $ 4,820 2 $ 5,520 3 $ 6,220 4 $ 6,920 Head of Household 1 $ 7,030 2 $ 7,880"]),
    "RI-dependents": ("https://tax.ri.gov/sites/g/files/xkgbur541/files/2025-11/ADV_2025_22_Inflation_Adjustments.pdf",
           ["personal and dependency exemption amounts by Tax Year 2025 2026 $5,100 $5,250"]),
    "OH-dependents": ("https://codes.ohio.gov/ohio-revised-code/section-5747.025", ["The personal exemption for the taxpayer, the taxpayer's spouse, and each dependent"]),
    "OH-senior": ("https://codes.ohio.gov/ohio-revised-code/section-5747.055", ["A credit equal to fifty dollars for each return"]),
    "NE-dependents": ("https://revenue.nebraska.gov/sites/default/files/doc/tax-forms/drafts/f_1040n.pdf",
           ["Total number of dependents listed", "Total Nebraska personal exemptions – add lines 4a, 4b, and 4c"]),
    "IN-exemptions": ("https://forms.in.gov/Download.aspx?id=17337",
           ["INDIANA 2026 IT-40PNR", "If you are married filing jointly, enter $2,000 on this line. All other filers* should enter $1,000 on this line",
            "You also get a $1,000 exemption for each dependent you are eligible to claim",
            "you and/or your spouse can take an additional $1,000 exemption. If you and/or your spouse (if filing a joint return) are legally blind, you and/or your spouse can take an additional $1,000 exemption",
            "An additional $1,500 exemption is allowed for certain dependent children"]),
    "GA-dependents": ("https://dor.georgia.gov/document/document/2026-it-511-individual-income-tax-booklet/download",
           ["Line 14: Dependent Exemption Multiply the number of dependents on Line 7c by $5,000"]),
    "CA-credits": ("https://www.ftb.ca.gov/about-ftb/newsroom/tax-news/2026/10.html",
           ["Personal and senior exemption credit amount for joint filers or surviving spouses $306 $316", "Dependent exemption credit $475 $491"]),
    "PA-WPTC": ("https://pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/formsforindividuals/pit/documents/dfo-02.pdf",
           ["The state credit equals 10 percent of your federal credit", "apply it to reduce your PA taxes or increase your refund"]),
    "IN-senior": ("https://forms.in.gov/Download.aspx?id=17337",
           ["An additional $500 exemption is available for you and/or your spouse (if filing a joint return) if you are age 65 or older and the amount on Indiana Schedule A, line 36A, is less than $40,000 (or if you are married filing separately and the amount on Indiana Schedule A, line 36A, is less than $20,000)"]),
    "OH-senior-limit": ("https://codes.ohio.gov/ohio-revised-code/section-5747.055",
           ["for taxpayers sixty-five years of age or older during the taxable year whose modified adjusted gross income, less applicable exemptions under section 5747.025 of the Revised Code, as shown on an individual or joint annual return is less than one hundred thousand dollars"]),
    "NJ-EITC-threshold": ("https://www.nj.gov/treasury/taxation/pdf/current/1040i.pdf", ["The NJEITC is 40% of the federal EIC"]),
    "NJ-no-tax": ("https://nj.gov/treasury/taxation/git_over.shtml",
           ["Filers with income of $10,000 or less for the entire year (single filers, married persons filing separately, and estates and trusts), and $20,000 or less for the entire year (married couples filing jointly, heads of household, and surviving spouses) pay no tax"]),
    "VA-EITC": ("https://www.tax.virginia.gov/sites/default/files/vatax-pdf/2025-760-instructions.pdf",
           ["Taxable Years 2025 and 2026, new legislation increased the refundable portion of the Virginia Earned Income Tax Credit from 15% to 20%", "Line 16b Multiply Line 14 by 20% (.20)"]),
    "IL-EITC": ("https://www.ilga.gov/legislation/ilcs/fulltext.asp?DocName=003500050K212",
           ["20% of the federal tax credit for each taxable year beginning on or after January 1, 2023"]),
    "IL-age-blind-statute": ("https://www.ilga.gov/legislation/ilcs/fulltext.asp?DocName=003500050K204",
           ["An additional exemption of $1,000 for the taxpayer if he or she has attained the age of 65", "An additional exemption of $1,000 for the taxpayer if he or she is blind",
            "an additional exemption equal to the basic amount for each exemption in excess of one allowable to such individual taxpayer"]),
    "IL-pub-132-2025": ("file://.kiro/scratch/il/pub-132.pdf",
           ["equal to 40% of the Illinois EITC", "under the age of 12 years old as of December 31, 2025", "20% of the federal EITC"]),
    "NY-EIC-current": ("https://www.tax.ny.gov/pit/credits/earned_income_credit.htm",
           ["The credit is generally equal to 30% of your allowable federal earned income credit, reduced by the amount of any household credit", "full-year residents—fully refundable"]),
    "PA-WPTC-years": ("https://www.pa.gov/content/dam/copapwp-pagov/en/revenue/documents/taxlawpoliciesbulletinsnotices/taxsummaries/documents/2025_tax_summary_nov.pdf",
           ["equal to 10% of their federal credit amount. This credit is effective beginning in tax year 2025"]),
    "MN-2026-inflation": ("https://revenue.mn.gov/sites/default/files/2025-12/inflation-adjusted-amounts-2026.pdf",
           ["All income tax amounts are for tax year 2026", "290.0121, Subd. 1 Dependent Exemption 2019 $5,300",
            "Disallowed Exemption Amount Married Joint or Surviving Spouse 2019 $366,700 Head of Household 2019 $305,600 Single 2019 $244,500 Married Separate 2019 $183,350",
            "Additional Standard Deduction for Aged or Blind Married or Surviving Spouse 2023 $1,600 Single, Head of Household 2023 $2,000",
            "Standard Deduction Limitation 1st Phase-Out Threshold 2023 $244,400 Married Separate 2023 $122,200"]),
    "NE-2026-booklet": ("https://revenue.nebraska.gov/sites/default/files/doc/tax-forms/2026/f_individual_income_tax_booklet.pdf",
           ["2026 Nebraska Individual Income Tax", "Single 0 $8,850 1 $10,900 2 $12,950 Married, Filing Jointly 0 $17,700 1 $19,400 2 $21,100 3 $22,800 4 $24,500",
            "Married, Filing Separately 0 $8,850 1 $10,550 2 $12,250 3 $13,950 4 $15,650", "Head of Household 0 $12,950 1 $15,000 2 $17,050"]),
    "MI-2026-446": ("https://michigan.gov/taxes/-/media/Project/Websites/taxes/Forms/SUW/TY2026/446_Withholding-Guide_2026.pdf",
           ["2026 Michigan Income Tax Withholding Guide", "Personal Exemption Amount: $5,900",
            "multiplying the personal exemption amount by the number of personal and dependency exemptions allowed under Part 1 of the Michigan Income Tax Act"]),
    "VA-age-deduction": ("https://law.lis.virginia.gov/vacode/title58.1/chapter3/section58.1-322.03/",
           ["A deduction in the amount of $12,000 for individuals born after January 1, 1939, who have attained the age of 65",
            "reduced by $1 for every $1 that the taxpayer's adjusted federal adjusted gross income exceeds $50,000 for single taxpayers or $75,000 for married taxpayers"]),
    "VA-age-vs-EITC": ("https://www.tax.virginia.gov/sites/default/files/vatax-pdf/2025-760-instructions.pdf",
           ["A taxpayer who claims an age deduction may NOT claim a disability income subtraction, Credit for Low-Income Individuals, Virginia Earned Income Credit, or Refundable Virginia Earned Income Credit"]),
    "MS-80-100-2025": ("file://.kiro/scratch/ms/80100251.pdf",
           ["2025 Form 80-100", "Married – Filing Joint or Combined Return $12,000 $4,600", "Married – Filing Separate Returns $6,000 $2,300",
            "Head of Family $8,000* $3,400 Single $6,000 $2,300", "Each dependent, other than yourself or spouse … $1,500",
            "Age 65 or over, taxpayer or spouse only", "Multiply line 9 by $1,500"]),
    "NY": ("https://www.tax.ny.gov/pdf/current_forms/it/it2105i.pdf",
           ["IT-2105-I (2026)", "$107,650 or less", "16,050", "11,200", "586 plus 5.40%", "4,191 plus 5.90%", "1,174 plus 5.40%",
            "8,391 plus 5.90%", "879 plus 5.40%", "5,564 plus 5.90%", "2,509,714 plus 10.9%", "2,477,939 plus 10.9%", "2,493,894 plus 10.9%"]),
    "NY-recapture": ("https://www.tax.ny.gov/pdf/current_forms/it/it2105i.pdf",
           ["Multiply line 2 by 5.40% (0.0540)", "Multiply line 2 by 5.90% (0.0590)", "$157,650 or more", "taxable income is $161,550 or less",
            "taxable income is $215,400 or less", "taxable income is $269,300 or less", "Divide line 6 by $50,000 and round the result to the fourth decimal place",
            "Multiply line 1 by 10.9% (0.109)"]),
    "NY-rows": ("https://www.tax.ny.gov/pdf/current_forms/it/it2105i.pdf",
           ['8,500 11,700 $ 332 plus 4.40%', '11,700 13,900 473 plus 5.15%', '13,900 80,650 586 plus 5.40%', '80,650 215,400 4,191 plus 5.90%', '215,400 1,077,550 12,141 plus 6.85%', '1,077,550 5,000,000 71,198 plus 9.65%', '5,000,000 25,000,000 449,714 plus 10.3%', '25,000,000 2,509,714 plus 10.9%', '17,150 23,600 $ 669 plus 4.40%', '23,600 27,900 953 plus 5.15%', '27,900 161,550 1,174 plus 5.40%', '161,550 323,200 8,391 plus 5.90%', '323,200 2,155,350 17,928 plus 6.85%', '2,155,350 5,000,000 143,430 plus 9.65%', '5,000,000 25,000,000 417,939 plus 10.3%', '25,000,000 2,477,939 plus 10.9%', '12,800 17,650 $ 499 plus 4.40%', '17,650 20,900 712 plus 5.15%', '20,900 107,650 879 plus 5.40%', '107,650 269,300 5,564 plus 5.90%', '269,300 1,616,450 15,101 plus 6.85%', '1,616,450 5,000,000 107,381 plus 9.65%', '5,000,000 25,000,000 433,894 plus 10.3%', '25,000,000 2,493,894 plus 10.9%']),
    "NY-credit-rows": ("https://www.tax.ny.gov/pdf/current_forms/it/it201i.pdf",
           ['$ 5,000 $75', '$ 5,000 $90 105', '5,000 6,000 60', '6,000 7,000 50', '7,000 20,000 45', '20,000 25,000 40', '25,000 28,000 20', '5,000 6,000 75 90', '6,000 7,000 65 80', '7,000 20,000 60 75', '20,000 22,000 60 70', '22,000 25,000 50 60', '25,000 28,000 40 45', '28,000 32,000 20 25']),
    "NY-recapture-amounts": ("https://www.tax.ny.gov/pdf/current_forms/it/it2105i.pdf",
           ['Recapture Base amount 4. 333', 'Incremental Benefit amount 5. 807', 'Recapture Base amount 4. 1,140', 'Incremental Benefit amount 5. 3,071', 'Recapture Base amount 4. 4,211', 'Incremental Benefit amount 5. 60,350', 'Recapture Base amount 4. 64,561', 'Incremental Benefit amount 5. 32,500', 'Recapture Base amount 4. 567', 'Incremental Benefit amount 5. 2,047', 'Recapture Base amount 4. 2,614', 'Incremental Benefit amount 5. 30,172', 'Recapture Base amount 4. 32,786', 'Recapture Base amount 4. 787', 'Incremental Benefit amount 5. 2,559', 'Recapture Base amount 4. 3,346', 'Incremental Benefit amount 5. 45,260', 'Recapture Base amount 4. 48,606'], "layout"),
    "NY-credit": ("https://www.tax.ny.gov/pdf/current_forms/it/it201i.pdf",
           ["household credit table 1", "28,000 32,000 20 25 30", "7,000 20,000 60 75 90", "20,000 22,000 60 70 80", "25,000 28,000 40 45 50"]),
    "NY-SS": ("https://www.tax.ny.gov/pdf/2025/inc/it201_2025_fill_in.pdf", ["Taxable amount of Social Security benefits (from line 15)"]),
    "MS": ("https://www.dor.ms.gov/individual/tax-rates",
           ["$12,000", "$ 6,000", "$ 4,600", "$ 2,300", "Tax Year 2026 Excess of $10,000 of Taxable Income is taxed @ 4%"]),
    "RI": ("https://tax.ri.gov/sites/g/files/xkgbur541/files/2025-11/ADV_2025_22_Inflation_Adjustments.pdf",
           ["$11,200", "$22,400", "$5,250", "$261,000", "82,050", "186,450", "3,076.88", "8,035.88", "5.99%"]),
    "NE": ("https://revenue.nebraska.gov/sites/default/files/doc/research/chronology/4-607table1.pdf",
           ["$176", "$8,850", "4,130", "24,760", "39,900", "8,250", "49,530", "79,800", "4.55%"]),
    "MN": ("https://www.revenue.state.mn.us/press-release/2025-12-16/minnesota-income-tax-brackets-standard-deduction-and-dependent-exemption",
           ["$33,310", "$109,430", "$203,150", "$48,700", "$193,480", "$337,930", "$30,600", "$15,300", "9.85%"]),
    "MN-statute": ("https://www.revisor.mn.gov/statutes/cite/290.0123", ["$220,650"]),
    "KS": ("https://ksrevenue.gov/pdf/k-40es26.pdf",
           ["Single $3,605", "Married Filing Joint $8,240", "$23,000", "$1,196 plus 5.58%", "$46,000", "$2,392 plus 5.58%"]),
    "KS-exemption": ("https://ksrevenue.gov/taxnotices/notice24-08.pdf", ["$18,320", "$9,160"]),
    "CA": ("https://www.ftb.ca.gov/about-ftb/newsroom/tax-news/2026/10.html",
           ["$5,900", "$11,800", "22,927", "54,316", "70,018", "86,654", "102,356", "522,385", "626,864", "1,044,771", "Single or married/RDP filing separately"]),
    "MA-statute": ("https://malegislature.gov/Laws/GeneralLaws/PartI/TitleIX/Chapter62/Section3", ["$4,400", "$6,800", "$8,800"]),
    "NC-statute": ("https://ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_105/GS_105-153.5.html", ["Head of Household 19,125", "Married, filing separately 12,750"]),
    "NE-1040N": ("https://revenue.nebraska.gov/sites/default/files/doc/tax-forms/drafts/f_1040n.pdf", ["$12,950 if head of household", "$8,850 if married, filing separately", "$17 6 times"]),
    "NE-HoH": ("https://revenue.nebraska.gov/sites/default/files/doc/tax-forms/drafts/2026_tax_calculation_schedule.pdf", ["7,700", "39,620", "59,160", "189.42", "1,309.81", "2,198.88"]),
    "MN-HoH": ("https://www.revenue.state.mn.us/press-release/2025-12-16/minnesota-income-tax-brackets-standard-deduction-and-dependent-exemption",
           ["up to $41,010", "$164,801 - $270,060", "up to $24,350", "$96,741 - $168,965", "Head of Household standard deduction - $23,000"]),
    "MN-MFS-limit": ("https://www.revisor.mn.gov/statutes/cite/290.0123", ["one-half of the adjusted gross income amounts"]),
    "KS-status": ("https://ksrevenue.gov/pdf/k-40es26.pdf", ["Married Filing Separate $4,120", "Head of Household $6,180", "SINGLE, HEAD OF HOUSEHOLD, OR MARRIED FILING SEPARATE"]),
    "MS-status": ("https://www.dor.ms.gov/individual/tax-rates", ["Head of Family $ 8,000", "Head of Family $ 3,400"]),
    "RI-status": ("https://tax.ri.gov/sites/g/files/xkgbur541/files/2025-11/ADV_2025_22_Inflation_Adjustments.pdf", ["Head of household $16,350 $16,800"]),
    "NJ-status": ("https://www.nj.gov/treasury/taxation/pdf/current/1040esi.pdf", ["Head of Household", "Table B"]),
    "ND-status": ("https://www.tax.nd.gov/sites/www/files/documents/forms/software-developer/individual-income-forms/28709-form-nd-1es-2026%20final.pdf",
           ["41,400", "152,425", "2,164.99", "66,400", "277,600", "4,118.40"]),
    "ND": ("https://www.tax.nd.gov/sites/www/files/documents/forms/software-developer/individual-income-forms/28709-form-nd-1es-2026%20final.pdf",
           ["49,575", "250,400", "3,916.09", "82,800", "304,850", "4,329.98", "1.95%", "2.50%"]),
    "CA-credit": ("https://www.ftb.ca.gov/about-ftb/newsroom/tax-news/2026/10.html",
                  ["Personal exemption credit amount for single, separate, and head of household taxpayers $153 $158", "joint filers or surviving spouses $306 $316"]),
    "CA-credit-limit": ("https://www.ftb.ca.gov/forms/2025/2025-540-booklet.html",
                        ["$252,203", "$504,411", "$378,310", "Divide line c by $2,500 ($1,250 if married/RDP filing separately)", "Multiply line d by $6"]),
    "WA": ("https://dor.wa.gov/taxes-rates/other-taxes/capital-gains-tax", ["The standard deduction for 2025 is $278,000"]),
    "WA-statute": ("https://app.leg.wa.gov/RCW/default.aspx?cite=82.87.150", ["the department must not adjust the applicable amounts"]),
    # Federally taxable Social Security subtracted or excluded (federalIncomeTreatment in src/data/state-taxes.ts).
    "CA-SS": ("https://www.ftb.ca.gov/file/personal/income-types/social-security.html", ["as a subtraction on California Adjustments"]),
    "CA-retirement": ("https://www.ftb.ca.gov/forms/2025/2025-1005-publication.pdf", ["generally the same as the federal treatment"]),
    "IL-SS": ("https://tax.illinois.gov/individuals/pension.html", ["Social Security", "Individual Retirement Accounts"]),
    "NC-SS": ("https://www.ncdor.gov/taxes-forms/individual-income-tax/filing-topics/social-security-and-railroad-retirement-benefits", ["social security"]),
    "MA-SS": ("https://budget.digital.mass.gov/govbudget/fy27/tax-expenditure-budget/personal-income-tax/exclusions-from-gross-income/1-009/", ["Social Security benefits are excluded from Massachusetts gross income"]),
    "MI-SS": ("https://www.michigan.gov/treasury/reference/taxpayer-notices/2025/11/17/social-security-taxation-changes-in-public-act-24-of-2025", ["deduct SSA income included in AGI"]),
    "IN-SS": ("https://forms.in.gov/Download.aspx?id=16353", ["Taxable Social Security benefits"]),
    "KY-SS": ("https://revenue.ky.gov/Forms/Schedule%20M%20(2025).pdf", ["taxable amount of Social Security"]),
    "GA-SS": ("https://www.audits2.ga.gov/wp-content/uploads/2023/11/Social-Security-Exclusion-Summary.pdf", ["fully exempts Social Security benefits"]),
    "OH-SS": ("https://dam.assets.ohio.gov/image/upload/v1767098956/tax.ohio.gov/forms/ohio_individual/individual/2025/scheduleofadjustments.pdf", ["Taxable Social Security benefits"]),
    "VA-SS": ("https://law.lis.virginia.gov/vacode/title58.1/chapter3/section58.1-322.02/", ["Benefits received under Title II of the Social Security Act"]),
    "NJ-SS": ("https://nj.gov/treasury/taxation/pdf/anchor/anchor-home-income.pdf", ["Social Security"]),
    "PA-retirement": ("https://pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/formsforindividuals/pit/documents/2025/2025_pa-40in.pdf",
                      ["Commonly recognized pension, old age, or retirement benefits paid after becoming eligible to retire, and retiring"]),
    "KS-SS": ("https://www.ksrevenue.gov/taxnotices/notice24-08.pdf", ["removes the income limitation"]),
    "KS-retirement": ("https://ksrevenue.gov/pdf/schs25.pdf", ["Retirement benefits specifically exempt from Kansas income tax"]),
    "MS-SS-retirement": ("https://dor.ms.gov/sites/default/files/individual/Individual%20Income%20Checklist.pdf",
                         ["Federal Social Security Act benefits", "Retirement income – normal distributions", "Retirement income – early distributions"]),
    "NE-SS-retirement": ("https://revenue.nebraska.gov/sites/default/files/doc/tax-forms/2025/f_1040N_Schs.pdf",
                         ["Social Security included in Federal AGI", "Military retirement benefits"]),
    "NC-retirement": ("https://www.ncdor.gov/2025-d-401-individual-income-tax-instructions/open", ["Bailey Settlement"]),
    "OH-retirement": ("https://tax.ohio.gov/help-center/faqs/income-retirement-income",
                      ["Generally, retirement income included in federal adjusted gross income is subject to Ohio income tax"]),
    "VA-retirement": ("https://tax.virginia.gov/news/virginia-taxes-and-your-retirement", ["Traditional IRAs", "taxable to Virginia as well"]),
    "IN-retirement": ("https://www.in.gov/dor/files/ib26.pdf", ["Pensions (taxable portion)"]),
    "KY-retirement": ("https://revenue.ky.gov/Forms/Schedule%20P%20(2025).pdf", ["Enter the lesser of line 2 or $31,110", "IRA accounts, 401(k)"]),
    "PA-SS": ("https://pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/formsforindividuals/pit/documents/2025/2025_pa-40in.pdf", ["INCOME NOT TAXABLE FOR PA PIT PURPOSES: • Social Security benefits"]),
}

os.makedirs("/tmp/src", exist_ok=True)
def compact(value):
    """Drop whitespace and dot leaders so table rows match however the PDF lays them out."""
    return re.sub(r"\s+|\.{2,}", "", value)


missing_total = 0
blocked = []
for code, (url, needles, *mode) in SOURCES.items():
    text = fetch(url, f"/tmp/src/check-{code}", layout=mode == ["layout"])
    if text is None:
        blocked.append(code)
        print(f"{code:13} fetch blocked; check {url} in a browser")
        continue
    flat = compact(text)
    missing = [needle for needle in needles if needle not in text and compact(needle) not in flat]
    missing_total += len(missing)
    print(f"{code:13} {len(needles) - len(missing)}/{len(needles)} found" + (f"  MISSING: {missing}" if missing else ""))
print("all fetched constants found" if missing_total == 0 else f"{missing_total} constants not found")
if blocked:
    print(f"not verified (fetch blocked): {', '.join(blocked)}")
