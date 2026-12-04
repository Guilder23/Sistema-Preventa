(function () {
    'use strict';

    function googleReady() {
        return Boolean(
            window.google &&
            window.google.maps &&
            typeof window.google.maps.Map === 'function' &&
            typeof window.google.maps.InfoWindow === 'function'
        );
    }

    var sharedInfoWindow = null;

    function positionValue(position) {
        return Array.isArray(position)
            ? { lat: Number(position[0]), lng: Number(position[1]) }
            : { lat: Number(position.lat), lng: Number(position.lng) };
    }

    function makePinElement() {
        var element = document.createElement('div');
        element.className = 'mapa-google-pin-marker';
        element.innerHTML =
            '<span class="mapa-google-pin-shape"><span class="mapa-google-pin-dot"></span></span>' +
            '<span class="mapa-cliente-label" hidden></span>';
        return element;
    }

    function makeLegacyPinIcon() {
        var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="48" viewBox="0 0 40 48">' +
            '<path d="M20 46C18 40 7 30 7 18a13 13 0 1 1 26 0c0 12-11 22-13 28z" fill="#3b94d9" stroke="#fff" stroke-width="2"/>' +
            '<circle cx="20" cy="18" r="5" fill="#fff"/></svg>';
        return {
            url: 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg),
            scaledSize: new google.maps.Size(40, 48),
            anchor: new google.maps.Point(20, 48),
            labelOrigin: new google.maps.Point(20, 3)
        };
    }

    function MapAdapter(element, options) {
        if (!googleReady()) throw new Error('Google Maps no está listo.');
        this.googleMap = new google.maps.Map(element, {
            center: { lat: -17.7833, lng: -63.1821 },
            zoom: 11,
            zoomControl: options.zoomControl !== false,
            streetViewControl: false,
            fullscreenControl: true,
            mapTypeControl: true,
            mapTypeControlOptions: {
                mapTypeIds: ['roadmap', 'satellite', 'hybrid', 'terrain']
            }
        });
    }

    MapAdapter.prototype.setView = function (position, zoom) {
        this.googleMap.setCenter(positionValue(position));
        if (zoom !== undefined) this.googleMap.setZoom(zoom);
    };

    MapAdapter.prototype.panTo = function (position, zoom) {
        this.googleMap.panTo(positionValue(position));
        if (zoom !== undefined) this.googleMap.setZoom(zoom);
    };

    MapAdapter.prototype.getBounds = function () {
        var bounds = this.googleMap.getBounds();
        if (!bounds) return null;
        return {
            getSouth: function () { return bounds.getSouthWest().lat(); },
            getWest: function () { return bounds.getSouthWest().lng(); },
            getNorth: function () { return bounds.getNorthEast().lat(); },
            getEast: function () { return bounds.getNorthEast().lng(); }
        };
    };

    MapAdapter.prototype.fitBounds = function (positions, options) {
        var bounds = new google.maps.LatLngBounds();
        positions.forEach(function (position) { bounds.extend(positionValue(position)); });
        var padding = options && options.padding ? options.padding : 24;
        if (Array.isArray(padding)) padding = Math.max(padding[0], padding[1]);
        this.googleMap.fitBounds(bounds, padding);
        if (options && options.maxZoom !== undefined) {
            google.maps.event.addListenerOnce(this.googleMap, 'idle', function () {
                if (this.getZoom() > options.maxZoom) this.setZoom(options.maxZoom);
            });
        }
    };

    MapAdapter.prototype.on = function (eventName, handler) {
        google.maps.event.addListener(this.googleMap, eventName === 'moveend' ? 'idle' : eventName, handler);
    };

    MapAdapter.prototype.getZoom = function () { return this.googleMap.getZoom() || 0; };
    MapAdapter.prototype.removeLayer = function (layer) { if (layer) layer.setMap(null); };
    MapAdapter.prototype.invalidateSize = function () {
        var map = this.googleMap;
        window.setTimeout(function () {
            google.maps.event.trigger(map, 'resize');
        }, 120);
    };

    function OverlayAdapter(position, options, isCircle) {
        var value = positionValue(position);
        this.options = options || {};
        this._listeners = [];
        this.markerLabel = null;
        this.markerContent = null;

        var useAdvanced = Boolean(window.__sistemaPreventaGoogleMapsMapId);
        if (isCircle && useAdvanced) {
            this.googleOverlay = new google.maps.marker.AdvancedMarkerElement({
                position: value,
                content: this.createCircleContent(),
                gmpDraggable: false,
                anchorLeft: '-50%',
                anchorTop: '-50%'
            });
            this.markerContent = this.googleOverlay.content;
        } else if (useAdvanced) {
            this.markerContent = makePinElement();
            this.markerLabel = this.markerContent.querySelector('.mapa-cliente-label');
            this.googleOverlay = new google.maps.marker.AdvancedMarkerElement({
                position: value,
                content: this.markerContent,
                gmpDraggable: this.options.draggable === true,
                title: this.options.title || '',
                anchorLeft: '-50%',
                anchorTop: '-100%'
            });
        } else if (isCircle) {
            this.googleOverlay = new google.maps.Marker({
                position: value,
                icon: {
                    path: google.maps.SymbolPath.CIRCLE,
                    scale: this.options.radius || 8,
                    fillColor: this.options.fillColor || '#2563eb',
                    fillOpacity: this.options.fillOpacity === undefined ? 1 : this.options.fillOpacity,
                    strokeColor: this.options.color || '#fff',
                    strokeWeight: this.options.weight || 2,
                    strokeOpacity: this.options.opacity === undefined ? 1 : this.options.opacity
                }
            });
        } else {
            this.googleOverlay = new google.maps.Marker({
                position: value,
                draggable: this.options.draggable === true,
                title: this.options.title || '',
                icon: makeLegacyPinIcon()
            });
        }
        this._path = this.markerContent || null;
        this.dragging = {
            enable: function () {
                if (this.googleOverlay.setDraggable) this.googleOverlay.setDraggable(true);
                else this.googleOverlay.gmpDraggable = true;
            }.bind(this),
            disable: function () {
                if (this.googleOverlay.setDraggable) this.googleOverlay.setDraggable(false);
                else this.googleOverlay.gmpDraggable = false;
            }.bind(this)
        };
    }

    OverlayAdapter.prototype.createCircleContent = function () {
        var element = document.createElement('span');
        element.className = 'mapa-google-circle-marker';
        element.style.width = (this.options.radius * 2 || 18) + 'px';
        element.style.height = (this.options.radius * 2 || 18) + 'px';
        element.style.backgroundColor = this.options.fillColor || '#2563eb';
        element.style.border = (this.options.weight || 2) + 'px solid ' + (this.options.color || '#fff');
        return element;
    };

    OverlayAdapter.prototype.addTo = function (target) {
        if (target && target.add) target.add(this);
        else this.setMap(target);
        return this;
    };

    OverlayAdapter.prototype.setMap = function (map) {
        this.googleOverlay.map = map ? (map.googleMap || map) : null;
        if (this.googleOverlay.setMap) this.googleOverlay.setMap(map ? (map.googleMap || map) : null);
    };

    OverlayAdapter.prototype.setLatLng = function (position) {
        this.googleOverlay.position = positionValue(position);
    };

    OverlayAdapter.prototype.getLatLng = function () {
        var position = this.googleOverlay.position;
        return {
            lat: typeof position.lat === 'function' ? position.lat() : position.lat,
            lng: typeof position.lng === 'function' ? position.lng() : position.lng
        };
    };

    OverlayAdapter.prototype.setStyle = function (style) {
        if (!this.markerContent) return;
        if (style.fillColor) this.markerContent.style.backgroundColor = style.fillColor;
        if (style.fillOpacity !== undefined) this.markerContent.style.opacity = style.fillOpacity;
        if (style.color) this.markerContent.style.borderColor = style.color;
        if (style.weight) this.markerContent.style.borderWidth = style.weight + 'px';
    };

    OverlayAdapter.prototype.setRadius = function (radius) {
        if (this.markerContent) {
            this.markerContent.style.width = radius * 2 + 'px';
            this.markerContent.style.height = radius * 2 + 'px';
        }
    };

    OverlayAdapter.prototype.bindTooltip = function (text, options) {
        if (this.markerLabel) {
            this.markerLabel.textContent = String(text).replace(/<[^>]*>/g, '');
            this.markerLabel.hidden = !(options && options.permanent);
        } else if (this.googleOverlay.setLabel && options && options.permanent) {
            this.googleOverlay.setLabel({
                text: String(text).replace(/<[^>]*>/g, ''),
                className: 'mapa-cliente-label mapa-cliente-label-legacy'
            });
        }
        return this;
    };

    OverlayAdapter.prototype.bindPopup = function (content) {
        this.popupContent = content;
        if (!this._popupListener) {
            this._popupListener = google.maps.event.addListener(this.googleOverlay, 'click', function () {
                this.openPopup();
            }.bind(this));
        }
        return this;
    };

    OverlayAdapter.prototype.setPopupContent = function (content) {
        this.popupContent = content;
    };

    OverlayAdapter.prototype.openPopup = function () {
        if (!this.popupContent) return this;
        if (!sharedInfoWindow) sharedInfoWindow = new google.maps.InfoWindow();
        sharedInfoWindow.close();
        sharedInfoWindow.setContent(this.popupContent);
        sharedInfoWindow.setOptions({
            disableAutoPan: true,
            maxWidth: 220,
            shouldFocus: false
        });
        sharedInfoWindow.open({
            map: this.googleOverlay.map,
            anchor: this.googleOverlay,
            shouldFocus: false
        });
        this.infoWindow = sharedInfoWindow;
        return this;
    };

    OverlayAdapter.prototype.closePopup = function () {
        if (sharedInfoWindow) sharedInfoWindow.close();
    };

    OverlayAdapter.prototype.on = function (eventName, handler) {
        var event = eventName === 'dragend' ? 'dragend' : eventName;
        this._listeners.push(google.maps.event.addListener(this.googleOverlay, event, function (eventData) {
            if (eventName === 'dragend') {
                handler({
                    target: {
                        getLatLng: function () {
                            var position = eventData && eventData.latLng;
                            if (!position) position = this.googleOverlay.position;
                            return {
                                lat: typeof position.lat === 'function' ? position.lat() : position.lat,
                                lng: typeof position.lng === 'function' ? position.lng() : position.lng
                            };
                        }.bind(this)
                    }
                });
            } else {
                handler(eventData);
            }
        }.bind(this)));
        return this;
    };

    function LayerGroup(map) {
        this.map = map;
        this.layers = [];
    }
    LayerGroup.prototype.addTo = function (map) { this.map = map; return this; };
    LayerGroup.prototype.add = function (layer) {
        var target = this.map && this.map.googleMap ? this.map.googleMap : this.map;
        layer.setMap(target);
        this.layers.push(layer);
    };
    LayerGroup.prototype.clearLayers = function () {
        this.layers.forEach(function (layer) { layer.setMap(null); });
        this.layers = [];
    };

    window.L = {
        map: function (target, options) {
            return new MapAdapter(typeof target === 'string' ? document.getElementById(target) : target, options || {});
        },
        layerGroup: function () { return new LayerGroup(null); },
        tileLayer: function () { return { addTo: function () { return this; } }; },
        marker: function (position, options) { return new OverlayAdapter(position, options, false); },
        circleMarker: function (position, options) { return new OverlayAdapter(position, options, true); },
        circle: function (position, options) {
            var circle = new google.maps.Circle({
                center: positionValue(position),
                radius: options.radius,
                fillColor: options.fillColor,
                fillOpacity: options.fillOpacity,
                strokeColor: options.color,
                strokeOpacity: options.opacity,
                strokeWeight: options.weight,
                clickable: false
            });
            circle.setLatLng = function (value) { circle.setCenter(positionValue(value)); };
            circle.setMap = function (map) { google.maps.Circle.prototype.setMap.call(circle, map ? (map.googleMap || map) : null); };
            circle.addTo = function (map) {
                if (map && typeof map.add === 'function') map.add(circle);
                else circle.setMap(map);
                return circle;
            };
            return circle;
        }
    };

    window.sistemaPreventaGoogleMapsWhenReady = function (callback) {
        if (googleReady()) {
            callback();
            return;
        }
        var intento = 0;
        var finalizado = false;
        function esperar() {
            if (finalizado) return;
            if (googleReady()) {
                finalizado = true;
                callback();
                return;
            }
            intento += 1;
            if (intento < 100) window.setTimeout(esperar, 50);
        }
        window.addEventListener('google-maps-ready', esperar, { once: true });
        esperar();
    };
})();
