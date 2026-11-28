"""Build the TripSphere assessment PDF from the verified local evidence."""
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.utils import ImageReader
from reportlab.platypus import Image, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

root = Path(__file__).resolve().parents[1]
output = root / "output"
evidence = output / "evidence"
target = output / "pdf" / "TripSphere-submission.pdf"
target.parent.mkdir(parents=True, exist_ok=True)
ink = colors.HexColor("#142c29")
green = colors.HexColor("#19564a")
muted = colors.HexColor("#506964")
light = colors.HexColor("#edf4ef")
styles = getSampleStyleSheet()
for key, font, size, leading, color in [
    ("Kicker", "Helvetica-Bold", 10, 14, green),
    ("TitleCustom", "Helvetica-Bold", 33, 37, ink),
    ("HeadingCustom", "Helvetica-Bold", 22, 26, ink),
    ("SubCustom", "Helvetica-Bold", 12, 16, green),
    ("BodyCustom", "Helvetica", 10.5, 15, ink),
    ("SmallCustom", "Helvetica", 9, 13, muted),
    ("TableHeader", "Helvetica-Bold", 9.5, 12, colors.white),
    ("Diagram", "Helvetica-Bold", 10, 14, green),
]:
    styles.add(ParagraphStyle(key, fontName=font, fontSize=size, leading=leading, textColor=color, spaceAfter=7))

story = []

def paragraph(value, kind="BodyCustom"):
    story.append(Paragraph(value, styles[kind]))

def page(label, title):
    story.append(PageBreak())
    paragraph(label, "Kicker")
    paragraph(title, "HeadingCustom")
    story.append(Spacer(1, 6))

def image(name, caption, max_height=380):
    path = evidence / name
    if path.exists():
        width, height = ImageReader(str(path)).getSize()
        ratio = min(485 / width, max_height / height)
        story.append(Image(str(path), width=width * ratio, height=height * ratio))
        story.append(Spacer(1, 6))
        paragraph(caption, "SmallCustom")

def table(headers, rows, widths):
    data = [[Paragraph(value, styles["TableHeader"]) for value in headers]]
    data.extend([[Paragraph(value, styles["SmallCustom"]) for value in row] for row in rows])
    result = Table(data, colWidths=widths, repeatRows=1)
    result.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), green), ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, light]),
        ("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 9),
        ("RIGHTPADDING", (0, 0), (-1, -1), 9), ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]))
    story.append(result)

paragraph("LOCAL ASSESSMENT PACKAGE  /  29 NOVEMBER 2026", "Kicker")
story.append(Spacer(1, 13))
paragraph("TripSphere", "TitleCustom")
paragraph("Travel booking and reservation platform", "HeadingCustom")
paragraph("A local implementation for comparison, date-based booking, sandbox checkout, traveler itineraries and property operations. This copy is prepared for review before GitHub publication.")
paragraph("Review details", "SubCustom")
table(["Item", "Location or status"], [
    ("Source and runtime data", r"D:\TripSphere"),
    ("Local application", "http://127.0.0.1:4318/"),
    ("Local API", "http://127.0.0.1:4318/api/v1"),
    ("Code publication", "Pending local review"),
    ("Public deployment", "Pending hosting, DNS and provider setup"),
], [155, 330])
story.append(Spacer(1, 14))
paragraph("Walkthrough", "SubCustom")
paragraph("Select Goa and one guest, open a room, sign in as Traveler, then simulate payment. The reservation appears in My trips. Cancel it to see the recorded refund. Sign in as Property manager and open Staff portal to review reservations and toggle room availability.")
paragraph("Reproduce the preview with <b>npm ci</b> and <b>npm run dev</b> from the project directory. The default loopback profile uses embedded PostgreSQL and fictional accounts. The running review uses native PostgreSQL and FastAPI.", "SmallCustom")

page("APPLICATION", "Traveler and staff views")
image("explore.png", "Explore view from the running local application.", 355)
image("staff-portal.png", "Staff portal showing the seeded property inventory.", 235)

page("DESIGN", "Services and data model")
paragraph("Service boundaries", "SubCustom")
paragraph("Browser &gt; Next.js App Router &gt; Express REST API &gt; PostgreSQL", "Diagram")
paragraph("Express &gt; FastAPI pricing and ranking", "Diagram")
paragraph("PostgreSQL outbox &gt; Redis and BullMQ &gt; SMTP sandbox", "Diagram")
paragraph("Express owns authoritative records. FastAPI receives bounded pricing and catalogue input. The worker reads committed outbox records and retries failed delivery.")
paragraph("Entity relationships", "SubCustom")
table(["Parent", "Related records"], [
    ("User", "Sessions, managed properties and owned holds"),
    ("Property / plan", "Rooms and their pricing and cancellation policies"),
    ("Room", "Date-based inventory holds"),
    ("Hold", "One payment result and, on success, one booking"),
    ("Booking", "Guest rows and confirmation/cancellation notifications"),
], [155, 330])
story.append(Spacer(1, 12))
paragraph("Reservation consistency", "SubCustom")
paragraph("The room row is locked during hold creation and checkout. After acquiring the lock, the API checks overlap using arrival-inclusive and departure-exclusive intervals. Expired holds release availability. A decline consumes the hold without creating a booking. A repeated payment reference or cancellation returns its recorded result. Confirmed bookings and the confirmation notification commit together.")
paragraph("The complete architecture, ER and sequence diagrams are in docs/architecture.md. API contracts and Postman examples are in docs/openapi.json and docs/tripsphere.postman_collection.json.", "SmallCustom")

page("VERIFICATION", "Local checks and evidence")
checks = []
for name, label in [
    ("embedded-tests.txt", "API integration / embedded PostgreSQL"),
    ("postgres-tests.txt", "API integration / PostgreSQL server"),
    ("python-tests.txt", "FastAPI pricing and ranking"),
    ("browser-tests.txt", "Browser booking and cancellation"),
    ("build.txt", "Production build and TypeScript"),
    ("audit.txt", "npm runtime dependency audit"),
    ("restore-check.txt", "Disposable PostgreSQL backup restore"),
    ("compose-config.txt", "Docker Compose configuration parse"),
    ("pricing-benchmark.txt", "10,000 quote correctness benchmark"),
]:
    path = evidence / name
    checks.append((label, name if path.exists() else "Evidence unavailable"))
table(["Check", "Evidence under output/evidence"], checks, [250, 235])
story.append(Spacer(1, 12))
paragraph("Key scenarios", "SubCustom")
paragraph("Two travelers racing for the same room; adjacent stays; expired inventory; rejected payment; cross-account booking access; duplicate payment; repeated cancellation; session rotation; and a processing-service outage. API and browser suites use fictional accounts and stay dates.")
paragraph("Incident response", "SubCustom")
paragraph("Identify the affected room or booking from the request ID, compare hold expiration and payment status, then reproduce the state on a disposable database. The operations guide covers overlap, inventory drift, payment mismatch, cancellation failure, service outage and notification retry.")
paragraph("The local database restore is separate from a cloud recovery drill. A hosted CI run, live HTTPS verification, production monitoring and external provider evidence are pending.", "SmallCustom")

page("ASSESSMENT CHECKLIST", "Implementation and remaining evidence")
table(["#", "Assessment", "Local status"], [
    ("01", "Travel frontend", "Local destination search, checkout, trips and staff inventory."),
    ("02", "Booking REST API", "Room availability, holds, checkout, itinerary, cancellation and refund records."),
    ("03", "Reservation database", "SQL schema, constraints and indexes for booking entities."),
    ("04", "Booking security", "Role and record scoping, rotating sessions and local credentials."),
    ("05", "Python pricing", "Seasonal pricing, guest surcharges, discount and tax. Express applies cancellation fees."),
    ("06", "Search and recommendations", "Availability aggregation in Express, FastAPI ranking and destination counts."),
    ("07", "Reservation consistency", "Room locks, hold expiration, replay handling, and release on decline."),
    ("08", "Travel integrations", "Local payment simulator and SMTP sandbox configuration. External provider callbacks, maps/geocoding and hotel feed pending."),
    ("09", "Docker travel stack", "Dockerfiles, Compose services and checks supplied. Docker runtime verification pending."),
    ("10", "Git and collaboration", "Local Git history prepared. Remote publication and collaboration evidence pending."),
    ("11", "CI/CD", "GitHub Actions workflow supplied. Hosted run and deployment automation evidence pending."),
    ("12", "Reservation testing", "API, Python and browser cases with local results."),
    ("13", "API documentation", "OpenAPI specification and Postman collection."),
    ("14", "Production deployment", "Caddy and deployment runbook. Public URL, HTTPS and monitoring pending."),
    ("15", "Incident simulation", "Conflict, expiry, decline, retry and outage tests. External incident drills pending."),
], [34, 140, 311])

def footer(canvas, doc):
    width, height = doc.pagesize
    canvas.setFillColor(green)
    canvas.rect(0, height - 11, width, 11, fill=1, stroke=0)
    canvas.setStrokeColor(light)
    canvas.line(55, 46, width - 55, 46)
    canvas.setFillColor(muted)
    canvas.setFont("Helvetica", 9)
    canvas.drawString(55, 31, "TripSphere  /  Local review")
    canvas.drawRightString(width - 55, 31, str(doc.page))

document = SimpleDocTemplate(str(target), pagesize=(595, 842), leftMargin=55, rightMargin=55, topMargin=49, bottomMargin=58,
                             title="TripSphere Project Submission", author="TripSphere")
document.build(story, onFirstPage=footer, onLaterPages=footer)
print(target)
