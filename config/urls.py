from django.urls import path
from adoptions import views

urlpatterns = [
    path("", views.home),
    path("api/<slug:action>/", views.api),
    path("photo/<int:pk>/", views.photo),
]
