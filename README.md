# Pet-adoption-system

## PawHaven

A classroom project for browsing dogs, cats and rabbits in Mogadishu, applying to adopt a pet, reviewing applications and confirming handover. All nine starting profiles are fictional. The illustrations and portraits were generated for the demo. Use fictional contact details and unique test passwords.

## Windows and VS Code

1. Extract the ZIP. Open the PawHaven folder containing manage.py in VS Code.
2. Install Python 3.12 or 3.13 if needed. Double-click Start-Windows.bat or run `.\Start-Windows.bat` in the terminal. The first run needs internet for Django.
3. Open http://127.0.0.1:8000/ and leave the terminal running. For a local manager, run `.\Create-Manager.bat` in a second terminal. Use the same lowercase email for Username and Email address. Password typing is invisible. Sign in from the regular website.
4. Change a template or a static file and refresh. The development server watches Python changes. For model changes, create and apply migrations. Stop with Ctrl+C.

Manual Windows commands in PowerShell, from this folder

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py test
.\.venv\Scripts\python.exe manage.py runserver
```

On macOS or Linux, create a virtual environment with `python3 -m venv .venv` and use `.venv/bin/python` in the remaining commands.

## Logical design

| Role | Operations |
| --- | --- |
| Guest | Browse, search, filter, open pet profiles and share a link |
| Adopter | Save and unsave, apply, view own decisions, withdraw before handover, print completed confirmations |
| Shelter staff | Add or edit profiles with photos, hide and restore eligible profiles, approve or decline with a message, record handover |
| Manager | All shelter tasks plus account totals, directory and staff access changes |

A regular registration creates an adopter. A manager uses People to grant or remove staff access. Verify staff identity independently before granting access because this classroom demo does not verify email ownership. Accounts with open applications cannot change role.

One applicant can have at most one open application per animal. Multiple adopters may apply while available. Approval reserves the pet for one family. A withdrawal releases that reservation. Handover changes Approved to Adopted and declines competing pending applications in the same transaction. A profile with active applications cannot be hidden. Once approved, the adopter or shelter can book, reschedule or cancel a 30-minute meeting for the next 30 days. The shelter takes one visit per slot between 09:00 and 17:00 Mogadishu time. A database constraint prevents double-booking. Cancelling a visit keeps the application approved. Withdrawal and handover release the slot. The dashboard shows the decision and refreshes every 30 seconds while visible. There is no email delivery or payment.

## Physical design

| Files | Purpose |
| --- | --- |
| manage.py and config/ | Django entry point, settings and routes |
| adoptions/models.py and migrations/ | Django User, Animal, Application and a many-to-many saved list in SQLite |
| adoptions/views.py | JSON actions, session authentication, CSRF, role checks and decisions |
| index.html and static/ | Shared HTML, CSS, JavaScript, local DM Sans font and images |
| pets.json | Sample profile data used by both installations |
| adoptions/tests.py | Django workflow and permission tests |
| worker/index.js and drizzle/ | Separate hosted API and D1 schema for the public demonstration |
| build.mjs, verify.mjs and local-db.mjs | Build and test the Worker using Node 24 and an in-memory test database |

The public demonstration uses a Cloudflare Worker and D1. Local VS Code uses Django and SQLite. The two versions share the interface and business rules. Their accounts and databases are independent. Never upload a private setup key, the local database, .local-key or a virtual environment to GitHub. Local Django settings are for development.

## Class demo in Somali

1. Fur bogga dadweynaha. Dooro Cats, kadib fur Milo. Faahfaahinta waa la arki karaa adigoon gelin koonto.
2. Guji Apply to adopt, kadib Create account. Ku qor xog tijaabo ah. Buuxi foomka korsashada oo dir.
3. Browser kale kaga gal koontada maamulaha. Ka fur Dashboard, Applications, Review. Guji Approve oo ku qor halka lagu kulmayo.
4. Koontada codsadaha ka guji Refresh. Tus Approved iyo farriinta. Fur Visits, dooro Book visit, kadibna taariikh iyo waqti. Tus sida loo beddelo ama loo baajiyo ballanta. Dib ugu noqo maamulka, dib u fur codsiga oo guji Confirm handover.
5. Codsaduhu hadda wuxuu ka daabacan karaa caddeynta View details, Print confirmation. Dashboard-ka People ayuu maamuluhu koonto kale uga dhigi karaa shaqaale.

