from django.contrib.auth.models import User
from django.db import models
from django.db.models import Q

class Animal(models.Model):
    name = models.CharField(max_length=45)
    species = models.CharField(max_length=10)
    breed = models.CharField(max_length=60)
    months = models.PositiveIntegerField()
    sex = models.CharField(max_length=8)
    area = models.CharField(max_length=70)
    story = models.TextField()
    photo = models.TextField()
    hidden = models.BooleanField(default=False)
    saved = models.ManyToManyField(User, blank=True)

class Application(models.Model):
    pet = models.ForeignKey(Animal, on_delete=models.PROTECT)
    applicant = models.ForeignKey(User, on_delete=models.PROTECT)
    phone = models.CharField(max_length=20)
    home = models.CharField(max_length=40)
    reason = models.TextField()
    status = models.CharField(max_length=16, default="Pending")
    note = models.TextField(blank=True)
    visit = models.CharField(max_length=16, null=True, blank=True)
    created = models.DateTimeField(auto_now_add=True)
    updated = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["visit"], condition=Q(status="Approved"), name="one_visit_per_slot"),
            models.UniqueConstraint(fields=["pet"], condition=Q(status__in=["Approved","Adopted"]), name="one_match"),
            models.UniqueConstraint(fields=["pet","applicant"], condition=Q(status__in=["Pending","Approved","Adopted"]), name="active_request")
        ]
