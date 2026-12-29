from django.contrib.auth.models import User
from django.test import TestCase, Client, override_settings
from .models import Application


@override_settings(PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class AdoptionsTest(TestCase):
    def setUp(self):
        self.owner, self.staff, self.one, self.two = [Client() for _ in range(4)]
        self.owner.force_login(User.objects.create_superuser("admin@example.com", "admin@example.com", "sample"))
        self.staff.force_login(User.objects.create_user("staff", is_staff=True))
        self.one.force_login(User.objects.create_user("first"))
        self.two.force_login(User.objects.create_user("second"))
        self.data = dict(id=1, phone="+12025550123", home="House", reason="I have a safe home.")
        self.note = dict(id=1, note="Arrange a meeting")

    def send(self, client, action, data=None, status=200):
        res = client.post(f"/api/{action}/", data or {}, content_type="application/json")
        self.assertEqual(res.status_code, status, res.content)
        return res.json()

    def test_public(self):
        self.assertContains(self.client.get("/"), "PawHaven")
        state = self.send(self.client, "state")
        self.assertEqual(len(state["pets"]), 9)
        self.assertFalse(state["apps"] or state["people"])
        self.send(self.client, "apply", self.data, 401)

    def test_accounts(self):
        info = dict(name="Test member", email="test@example.com", password="Pet-example-937", role="manager")
        self.send(self.client,"register",info)
        self.assertEqual(self.send(self.client,"state")["user"]["role"],"adopter")
        self.send(self.client,"logout")
        self.assertIsNone(self.send(self.client,"state")["user"])
        self.send(self.client,"login",info)
        self.send(self.client,"register",info,409)

    def test_private_requests(self):
        self.send(self.one,"apply",self.data)
        self.send(self.one,"apply",self.data,409)
        self.assertFalse(self.send(self.two,"state")["apps"])
        self.send(self.two,"withdraw",self.note,403)
        self.send(self.one,"approve",self.note,403)
        self.send(self.staff,"hide",self.note,409)
        self.send(self.staff,"decline",self.note)
        self.assertEqual(self.send(self.one,"state")["apps"][0]["status"],"Declined")

    def test_exclusive_adoption(self):
        self.send(self.one,"apply",self.data)
        self.send(self.two,"apply",self.data)
        self.send(self.staff,"approve",self.note)
        self.send(self.owner,"approve",dict(self.note,id=2),409)
        self.assertEqual(self.send(self.client,"state")["pets"][0]["status"],"Reserved")
        self.send(self.staff,"complete",self.note)
        self.assertEqual(list(Application.objects.order_by("pk").values_list("status",flat=True)),["Adopted","Declined"])
        self.send(self.one,"withdraw",self.note,409)
        self.send(self.two,"apply",self.data,409)

    def test_withdrawal(self):
        self.send(self.one,"apply",self.data)
        self.send(self.staff,"approve",self.note)
        self.send(self.one,"withdraw",self.note)
        self.send(self.two,"apply",self.data)

    def test_roles(self):
        data=dict(id=User.objects.get(username="first").pk,role="staff")
        self.send(self.staff,"role",data,403)
        self.send(self.owner,"role",data)
        self.assertEqual(self.send(self.one,"state")["user"]["role"],"staff")
        self.send(self.owner,"role",dict(data,role="adopter"))
        self.send(self.one,"apply",self.data)
        self.send(self.owner,"role",data,409)

    def test_saves_and_hide(self):
        self.send(self.one,"save",self.note)
        self.assertTrue(self.send(self.one,"state")["pets"][0]["saved"])
        self.assertFalse(self.send(self.two,"state")["pets"][0]["saved"])
        self.send(self.one,"unsave",self.note)
        self.send(self.one,"hide",self.note,403)
        self.send(self.staff,"hide",self.note)
        self.assertEqual(len(self.send(self.one,"state")["pets"]),8)
        self.send(self.staff,"restore",self.note)
        self.assertEqual(len(self.send(self.one,"state")["pets"]),9)

    def test_pet_editor(self):
        data=dict(name="Coco",species="Cat",breed="Tabby",area="Hodan",months=6,sex="Female",
                  story="Enjoys play.",photo="data:image/jpeg;base64,/9j/2Q==")
        self.send(self.one,"add",data,403)
        self.send(self.staff,"add",data)
        self.assertEqual(self.client.get("/photo/10/").status_code,200)
        self.send(self.staff,"edit",dict(data,id=10,name="Pearl"))
        self.assertEqual(self.send(self.client,"state")["pets"][0]["name"],"Pearl")


    def test_visits(self):
        from datetime import timedelta
        from django.utils import timezone
        self.send(self.one,"apply",self.data)
        self.send(self.two,"apply",dict(self.data,id=2))
        self.send(self.staff,"approve",self.note)
        self.send(self.staff,"approve",dict(self.note,id=2))
        day=(timezone.now().date()+timedelta(days=2)).isoformat()
        slot=day+"T10:30"
        first=dict(id=1,visit=slot)
        second=dict(id=2,visit=slot)
        self.send(self.two,"book",first,403)
        self.send(self.one,"book",dict(first,visit="2000-01-01T09:30"),400)
        self.send(self.one,"book",dict(first,visit=day+"T17:00"),400)
        self.send(self.one,"book",first)
        self.send(self.two,"book",second,409)
        self.send(self.owner,"book",dict(first,visit=day+"T11:00",previous=slot))
        self.send(self.two,"book",second)
        self.send(self.two,"unbook",dict(id=2,previous=slot))
        self.assertEqual(self.send(self.two,"state")["apps"][0]["status"],"Approved")
        self.assertIsNone(self.send(self.two,"state")["apps"][0]["visit"])
        self.send(self.one,"withdraw",first)
        self.assertIsNone(self.send(self.one,"state")["apps"][0]["visit"])

