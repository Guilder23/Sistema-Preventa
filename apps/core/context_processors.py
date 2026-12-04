def theme_flags(request):
    """Flags globales de UI.

    El modo oscuro queda comentado temporalmente para mantener el sistema
    siempre en tema claro.
    """

    from django.conf import settings

    # return {"theme_allowed": True}
    return {
        "theme_allowed": False,
        "google_maps_browser_key": settings.GOOGLE_MAPS_BROWSER_KEY,
    }
