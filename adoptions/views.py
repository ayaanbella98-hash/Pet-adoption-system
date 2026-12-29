from datetime import datetime, timedelta, timezone as tz
import base64
import json
import re
from django.conf import settings
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.models import User
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import transaction, IntegrityError
from django.http import JsonResponse, HttpResponse, Http404
from django.utils import timezone
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_POST
from django.views.decorators.cache import never_cache
from .models import Animal, Application


@ensure_csrf_cookie
@never_cache
def home(request):
    return HttpResponse((settings.BASE_DIR / "index.html").read_bytes())


@never_cache
def photo(request, pk):
    pet = Animal.objects.filter(pk=pk, hidden=False).first()
    if not pet or not pet.photo.startswith("data:"):
        raise Http404
    return HttpResponse(base64.b64decode(pet.photo.split(",")[1]), content_type="image/jpeg")


def error(message="Permission denied.", status=403):
    return JsonResponse({"error":message}, status=status)


def conflict():
    return error("Already registered or unavailable. Refresh and check the status.",409)


def ok():
    return JsonResponse({"ok":True})


def info(u):
    return dict(id=u.id, name=u.first_name or u.username, email=u.email,
                role="manager" if u.is_superuser else "staff" if u.is_staff else "adopter")


def state(u):
    people = [info(x) for x in User.objects.order_by("first_name")] if u.is_superuser else []
    rows = Application.objects.select_related("applicant").order_by("-updated","-pk")
    if not u.is_staff:
        rows = rows.filter(applicant_id=u.pk)
    apps = [dict(id=a.id, pet=a.pet_id, applicant=a.applicant_id, name=info(a.applicant)["name"],
                 email=a.applicant.email, phone=a.phone, home=a.home, reason=a.reason,
                 status=a.status, note=a.note, visit=a.visit, created=a.created, updated=a.updated) for a in rows]
    matches = dict(Application.objects.filter(status__in=["Approved","Adopted"]).values_list("pet_id","status"))
    saved = set(Animal.objects.filter(saved=u).values_list("pk",flat=True)) if u.is_authenticated else set()
    pets = []
    for p in Animal.objects.order_by("id"):
        if p.hidden and not u.is_staff and not any(a["pet"]==p.pk for a in apps):
            continue
        status = matches.get(p.pk, "Available")
        pets.append(dict(id=p.pk, name=p.name, species=p.species, breed=p.breed, area=p.area,
                         months=p.months, sex=p.sex, story=p.story, hidden=p.hidden, saved=p.pk in saved,
                         photo=p.photo if p.photo.startswith("/") else f"/photo/{p.pk}/",
                         status="Hidden" if p.hidden else "Reserved" if status=="Approved" else status))
    pets.sort(key=lambda p:-p["id"] if p["id"]>9 else p["id"])
    return JsonResponse(dict(user=info(u) if u.is_authenticated else None, pets=pets, apps=apps, people=people))


def field(data, key, length):
    s = data.get(key, "")
    if not isinstance(s,str) or not 0 < len(s.strip()) <= length:
        raise ValueError
    return s.strip()


def access(request, action, d):
    if action=="setup":
        return error("For a local manager, use manage.py createsuperuser with your email as username.")
    email = field(d,"email",150).lower()
    validate_email(email)
    password=d["password"]
    if action=="register":
        name=field(d,"name",60)
        if len(name)<2 or not 10<=len(password)<=128 or not re.search("[a-zA-Z]",password):
            return error("Use your name and a password of 10–128 characters including letters.",400)
        u=User.objects.create_user(email,email,password,first_name=name)
    else:
        u=authenticate(request,username=email,password=password)
        if not u:
            return error("Email or password incorrect.")
    login(request,u)
    return ok()


@require_POST
@never_cache
def api(request, action):
    try:
        if len(request.body)>310000:
            return error("Image too large.",400)
        d=json.loads(request.body)
        if not isinstance(d,dict):
            raise ValueError
        if action=="state":
            return state(request.user)
        if action=="logout":
            logout(request)
            return ok()
        if action in ["register","login","setup"]:
            return access(request,action,d)
        if not request.user.is_authenticated:
            return error("Please sign in again.",401)
        with transaction.atomic():
            return mutate(request.user, action, d)
    except IntegrityError:
        return conflict()
    except (ValueError,KeyError,ValidationError,TypeError,OverflowError):
        return error("Please check the fields and try again.",400)


def mutate(u,action,d):
    pk=int(d.get("id",0))
    if action=="role":
        if not u.is_superuser or d["role"] not in ["staff","adopter"]:
            return error()
        target=User.objects.select_for_update().filter(pk=pk,is_superuser=False).first()
        if not target or Application.objects.filter(applicant=target,status__in=["Pending","Approved"]).exists():
            return conflict()
        target.is_staff=d["role"]=="staff"
        target.save(update_fields=["is_staff"])
        return ok()
    if action in ("book", "unbook"):
        app=Application.objects.select_for_update().filter(pk=pk,status="Approved").first()
        if not app or (app.applicant_id != u.pk and not u.is_staff):
            return error()
        if (app.visit or "") != d.get("previous",""):
            return conflict()
        if action=="book":
            visit=field(d,"visit",16)
            slot=datetime.strptime(visit,"%Y-%m-%dT%H:%M")
            now=timezone.now().astimezone(tz(timedelta(hours=3))).replace(tzinfo=None)
            if (slot.strftime("%Y-%m-%dT%H:%M")!=visit or not 9<=slot.hour<17
                    or slot.minute not in [0,30] or not now<slot<=now+timedelta(days=30)):
                return error("Choose a future half-hour slot from 09:00 to 16:30 within 30 days.",400)
            if Application.objects.filter(status="Approved",visit=visit).exclude(pk=app.pk).exists():
                return error("That slot is booked. Please choose another time.",409)
            app.visit=visit
        else:
            app.visit=None
        app.save(update_fields=["visit","updated"])
        return ok()
    if action in ["approve","decline","withdraw","complete"]:
        return decision(u,action,pk,d)
    pet=Animal() if action=="add" else Animal.objects.select_for_update().filter(pk=pk).first()
    if not pet:
        return conflict()
    if action in ["save","unsave"]:
        if u.is_staff or pet.hidden:
            return error()
        if action=="save":
            pet.saved.add(u)
        else:
            pet.saved.remove(u)
        return ok()
    current=Application.objects.filter(pet=pet) if pet.pk else Application.objects.none()
    if current.filter(status__in=["Approved","Adopted"]).exists():
        return conflict()
    if action=="apply":
        if u.is_staff or pet.hidden:
            return error()
        phone=re.sub(r"[\s-]","",field(d,"phone",20))
        reason=field(d,"reason",900)
        if not re.fullmatch(r"\+?[0-9]{7,15}",phone) or len(reason)<10:
            return error("Please check your phone and care plan.",400)
        Application.objects.create(pet=pet,applicant=u,phone=phone,home=field(d,"home",40),reason=reason)
        return ok()
    if not u.is_staff:
        return error()
    if action in ["hide","restore"]:
        if current.filter(status="Pending").exists():
            return conflict()
        pet.hidden=action=="hide"
    elif action in ["add","edit"]:
        if d["species"] not in ["Dog","Cat","Rabbit"] or d["sex"] not in ["Male","Female"] or not 1<=int(d["months"])<=480:
            raise ValueError
        pet.name,pet.species,pet.breed=field(d,"name",45),d["species"],field(d,"breed",60)
        pet.months,pet.sex,pet.area=int(d["months"]),d["sex"],field(d,"area",70)
        pet.story=field(d,"story",900)
        if d.get("photo") or not pet.pk:
            photo=field(d,"photo",280000)
            if not re.fullmatch(r"data:image/jpeg;base64,/9j/[a-zA-Z0-9+/=]+",photo):
                raise ValueError
            base64.b64decode(photo.split(",")[1],validate=True)
            pet.photo=photo
    else:
        return error()
    pet.save()
    return ok()


def decision(u,action,pk,d):
    pet_id=Application.objects.filter(pk=pk).values_list("pet_id",flat=True).first()
    if not pet_id:
        return conflict()
    Animal.objects.select_for_update().get(pk=pet_id)
    app=Application.objects.select_for_update().get(pk=pk)
    if action=="withdraw":
        if app.applicant_id!=u.pk:
            return error()
        if app.status not in ["Pending","Approved"]:
            return conflict()
        app.status,app.note,app.visit="Withdrawn","",None
    elif not u.is_staff or app.applicant_id==u.pk:
        return error()
    elif action=="complete":
        if app.status!="Approved":
            return conflict()
        app.status,app.visit="Adopted",None
        Application.objects.filter(pet_id=pet_id,status="Pending").update(
            status="Declined",note="This pet has been adopted by another family.",updated=timezone.now())
    else:
        if app.status!="Pending":
            return conflict()
        app.status="Approved" if action=="approve" else "Declined"
        app.note=field(d,"note",500)
    app.save()
    return ok()

