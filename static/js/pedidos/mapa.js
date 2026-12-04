// Configuración de URL de puntos (Django la inyecta en un atributo data-url del div del mapa)
var PEDIDOS_MAPA_PUNTOS_URL = null;

(function () {
  function setInfo(text) {
    var el = document.getElementById('mapaPedidosInfo');
    if (el) el.textContent = text || '';
  }

  function normText(v) {
    return (v || '').toString().trim().toLowerCase();
  }

  function safeText(v) {
    return (v || '').toString();
  }

  function el(id) {
    return document.getElementById(id);
  }

  function setHidden(node, hidden) {
    if (!node) return;
    if (hidden) node.setAttribute('hidden', '');
    else node.removeAttribute('hidden');
  }

  function escapeHtml(str) {
    return safeText(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function init() {
    var mapEl = document.getElementById('mapaPedidos');
    if (!mapEl) return;


    var map = L.map('mapaPedidos', { zoomControl: true });

    map.setView([-17.7833, -63.1821], 12);

    // Obtener la URL de puntos desde el atributo data-url
    PEDIDOS_MAPA_PUNTOS_URL = mapEl.getAttribute('data-url');
    var url = PEDIDOS_MAPA_PUNTOS_URL;
    if (!url) {
      setInfo('No se configuró la URL de puntos.');
      return;
    }

    setInfo('Cargando pedidos pendientes...');

    var searchInput = el('repartidorBuscar');
    var searchWrap = el('repartidorSearchWrap');
    var filtrosWrap = el('repartidorFiltros');
    var estadoSelect = el('repartidorEstado');
    var fechaInput = el('repartidorFecha');
    var btnFiltro = el('btnRepartidorFiltro');
    var btnMiUbicacion = el('btnMiUbicacion');

    var bottom = el('repartidorBottom');
    var bottomTitulo = el('repartidorTitulo');
    var bottomDireccion = el('repartidorDireccion');
    var bottomMeta = el('repartidorMeta');
    var bottomFoto = el('repartidorFoto');
    var bottomFotoEmpty = el('repartidorFotoEmpty');
    var btnCerrar = el('repartidorCerrar');
    var btnMapsCliente = el('btnAbrirGoogleMaps');
    var btnRegistrarEntrega = el('btnRegistrarEntregaMapa');

    var imgViewer = el('imgViewer');
    var imgViewerImg = el('imgViewerImg');
    var imgViewerClose = el('imgViewerClose');


    // Mostrar/ocultar filtros (igual que clientes)
    if (btnFiltro && filtrosWrap) {
      btnFiltro.addEventListener('click', function () {
        filtrosWrap.hidden = !filtrosWrap.hidden;
      });
    }

    if (searchWrap) {
      // si se toca el contenedor del buscador, enfoca el input
      searchWrap.addEventListener('click', function () {
        if (searchInput) searchInput.focus();
      });
    }

    function hideBottom() {
      setHidden(bottom, true);
    }

    function openImageViewer(url) {
      if (!imgViewer || !imgViewerImg) return;
      if (!url) return;
      imgViewerImg.src = url;
      setHidden(imgViewer, false);
    }

    function closeImageViewer() {
      if (!imgViewer || !imgViewerImg) return;
      setHidden(imgViewer, true);
      imgViewerImg.removeAttribute('src');
    }

    if (imgViewerClose) {
      imgViewerClose.addEventListener('click', function () {
        closeImageViewer();
      });
    }
    if (imgViewer) {
      imgViewer.addEventListener('click', function (e) {
        // cerrar tocando el fondo (pero no la imagen)
        if (e.target === imgViewer) closeImageViewer();
      });
    }

    if (btnCerrar) {
      btnCerrar.addEventListener('click', function () {
        hideBottom();
      });
    }

    var layerGroup = L.layerGroup().addTo(map);
    var userLocationLayer = L.layerGroup().addTo(map);
    var markersByPedido = Object.create(null);
    var allPuntos = [];
    var selectedPedidoId = null;
    var userMarker = null;
    var userAccuracyCircle = null;
    var userLocationWatchId = null;
    var userLocationCentered = false;

    function markerColorByEstado(estado) {
      if (estado === 'vendido') return '#28a745';
      if (estado === 'anulado') return '#dc3545';
      if (estado === 'no_entregado') return '#6c757d';
      return '#ffc107';
    }

    function buildPopupHtml(p) {
      var popup = '<strong>Pedido #' + escapeHtml(p.pedido_id || '') + '</strong>';
      if (p.cliente) popup += '<br><small><b>Cliente:</b> ' + escapeHtml(p.cliente) + '</small>';
      if (p.estado_str) popup += '<br><small><b>Estado:</b> ' + escapeHtml(p.estado_str) + '</small>';
      if (p.ci_nit) popup += '<br><small>CI/NIT: ' + escapeHtml(p.ci_nit) + '</small>';
      if (p.telefono) popup += '<br><small>Tel: ' + escapeHtml(p.telefono) + '</small>';
      if (p.direccion) popup += '<br><small>' + escapeHtml(p.direccion) + '</small>';
      if (p.fecha_entrega) popup += '<br><small><b>F. Entrega:</b> ' + escapeHtml(p.fecha_entrega) + '</small>';
      if (p.total) popup += '<br><small><b>Total:</b> Bs ' + escapeHtml(p.total) + '</small>';
      return popup;
    }

    function buildGoogleMapsUrl(lat, lng) {
      return 'https://www.google.com/maps?q=' + encodeURIComponent(lat + ',' + lng);
    }

    function showBottom(p) {
      if (!bottom || !bottomTitulo || !bottomDireccion || !bottomMeta) return;

      bottomTitulo.textContent = safeText(p.cliente || ('Pedido #' + (p.pedido_id || '')));
      bottomDireccion.textContent = safeText(p.direccion || '');

      var meta = [];
      if (p.estado_str) meta.push('Estado: ' + safeText(p.estado_str));
      if (p.fecha_entrega) meta.push('Entrega: ' + safeText(p.fecha_entrega));
      if (p.total) meta.push('Total: Bs ' + safeText(p.total));
      bottomMeta.textContent = meta.join(' • ');

      if (btnMapsCliente) {
        if (typeof p.lat === 'number' && typeof p.lng === 'number') {
          btnMapsCliente.href = buildGoogleMapsUrl(p.lat, p.lng);
          btnMapsCliente.style.display = 'inline-flex';
        } else {
          btnMapsCliente.removeAttribute('href');
          btnMapsCliente.style.display = 'none';
        }
      }

      if (btnRegistrarEntrega) {
        if (normText(p.estado) === 'pendiente' && p.pedido_id) {
          btnRegistrarEntrega.dataset.pedidoId = p.pedido_id;
          btnRegistrarEntrega.dataset.pedidoLabel = '#' + p.pedido_id;
          setHidden(btnRegistrarEntrega, false);
        } else {
          setHidden(btnRegistrarEntrega, true);
        }
      }

      if (bottomFoto && bottomFotoEmpty) {
        var url = safeText(p.foto_url || '');
        if (url) {
          bottomFoto.src = url;
          bottomFoto.style.display = 'block';
          bottomFotoEmpty.style.display = 'none';
        } else {
          bottomFoto.removeAttribute('src');
          bottomFoto.style.display = 'none';
          bottomFotoEmpty.style.display = 'flex';
        }
      }

      setHidden(bottom, false);
    }

    function matchesFilters(p) {
      var q = normText(searchInput && searchInput.value);
      var estado = (estadoSelect && estadoSelect.value) ? estadoSelect.value : '';
      var fecha = (fechaInput && fechaInput.value) ? fechaInput.value : '';

      if (estado && normText(p.estado) !== estado) return false;
      // Filtrado por fecha de entrega registrada (fecha_iso: YYYY-MM-DD)
      if (fecha && !p.fecha_iso) return false; // excluir sin fecha de entrega
      if (fecha && p.fecha_iso !== fecha) return false;

      if (!q) return true;

      var hay = [
        p.cliente,
        p.ci_nit,
        p.telefono,
        p.direccion,
        p.estado_str,
      ].map(normText).join(' ');

      return hay.indexOf(q) !== -1;
    }

    function selectPedido(pedidoId) {
      selectedPedidoId = pedidoId;
      var p = null;
      for (var i = 0; i < allPuntos.length; i++) {
        if (String(allPuntos[i].pedido_id) === String(pedidoId)) {
          p = allPuntos[i];
          break;
        }
      }
      if (!p) {
        hideBottom();
        return;
      }
      // Quitar selección previa
      Object.keys(markersByPedido).forEach(function (pid) {
        var marker = markersByPedido[pid];
        if (marker && marker._path) {
          marker._path.classList.remove('selected-marker');
          // Restaurar color según estado
          var punto = allPuntos.find(function (p) { return String(p.pedido_id) === String(pid); });
          var color = punto ? markerColorByEstado(normText(punto.estado)) : marker.options.fillColor;
          marker.setStyle && marker.setStyle({
            stroke: true,
            color: '#fff',
            weight: 2,
            fillColor: color,
            fillOpacity: 0.9,
            radius: 9
          });
        }
      });
      // Resaltar el marcador seleccionado
      var markerSel = markersByPedido[String(pedidoId)];
      if (markerSel && markerSel._path) {
        markerSel._path.classList.add('selected-marker');
        // Aplicar estilos extra para asegurar visibilidad en todos los navegadores
        markerSel.setStyle && markerSel.setStyle({
          stroke: true,
          color: '#222',
          weight: 4,
          fillColor: '#007bff',
          fillOpacity: 1,
          radius: 12
        });
      }
      showBottom(p);
    }

    function render() {
      layerGroup.clearLayers();
      markersByPedido = Object.create(null);

      var bounds = [];
      var visibles = 0;

      allPuntos.forEach(function (p) {
        if (typeof p.lat !== 'number' || typeof p.lng !== 'number') return;
        if (!matchesFilters(p)) return;

        visibles += 1;
        var nombreCliente = p.cliente || 'Cliente';
        var color = markerColorByEstado(normText(p.estado));

        var marker = L.circleMarker([p.lat, p.lng], {
          radius: 9,
          fillColor: color,
          color: '#fff',
          weight: 2,
          opacity: 1,
          fillOpacity: 0.9
        })
          .addTo(layerGroup)
          .bindTooltip(
            '<span class="mapa-label" data-pedido-id="' + escapeHtml(p.pedido_id) + '">' + escapeHtml(nombreCliente) + '</span>',
            {
            permanent: true,
            direction: 'top',
            offset: [0, -12],
            className: 'mapa-cliente-label'
            }
          )
          .bindPopup(buildPopupHtml(p));

        marker.on('click', function () {
          selectPedido(p.pedido_id);
        });

        // Si este es el seleccionado, resáltalo
        setTimeout(function () {
          if (selectedPedidoId && String(p.pedido_id) === String(selectedPedidoId) && marker._path) {
            marker._path.classList.add('selected-marker');
          }
        }, 0);

        markersByPedido[String(p.pedido_id)] = marker;
        bounds.push([p.lat, p.lng]);
      });

      if (bounds.length) {
        map.fitBounds(bounds, { padding: [24, 24] });
      }

      // Si la selección ya no está visible, cerramos la tarjeta.
      if (selectedPedidoId != null) {
        var stillVisible = false;
        for (var k = 0; k < allPuntos.length; k++) {
          if (String(allPuntos[k].pedido_id) === String(selectedPedidoId) && matchesFilters(allPuntos[k])) {
            stillVisible = true;
            break;
          }
        }
        if (!stillVisible) hideBottom();
      }

      if (visibles === 0) {
        setInfo('No hay pedidos que coincidan con los filtros.');
      } else {
        setInfo('Mostrando ' + visibles + ' pedido(s) en el mapa.');
      }
    }

    function updateUserLocationMarker(lat, lng, accuracy) {
      var latLng = [lat, lng];
      var radius = Math.max(Math.min((accuracy || 20), 25), 8);

      if (!userMarker) {
        userMarker = L.circleMarker(latLng, {
          radius: 8,
          fillColor: '#2563eb',
          color: '#ffffff',
          weight: 3,
          opacity: 1,
          fillOpacity: 0.95,
          zIndexOffset: 1000
        }).addTo(userLocationLayer);
        userMarker.bindTooltip('Tu ubicación');
        userMarker.bindPopup(
          '<div style="min-width: 180px;">' +
            '<div style="font-weight: 600; margin-bottom: 6px;">Tu ubicación</div>' +
            '<a href="' + buildGoogleMapsUrl(lat, lng) + '" target="_blank" rel="noopener" style="display: inline-block; padding: 6px 10px; background: #2563eb; color: #fff; border-radius: 6px; text-decoration: none; font-size: 12px;">Abrir en Google Maps</a>' +
          '</div>',
          { autoPan: true, maxWidth: 220 }
        );
      } else {
        userMarker.setLatLng(latLng);
        userMarker.setPopupContent(
          '<div style="min-width: 180px;">' +
            '<div style="font-weight: 600; margin-bottom: 6px;">Tu ubicación</div>' +
            '<a href="' + buildGoogleMapsUrl(lat, lng) + '" target="_blank" rel="noopener" style="display: inline-block; padding: 6px 10px; background: #2563eb; color: #fff; border-radius: 6px; text-decoration: none; font-size: 12px;">Abrir en Google Maps</a>' +
          '</div>'
        );
      }

      if (!userAccuracyCircle) {
        userAccuracyCircle = L.circle(latLng, {
          radius: radius,
          fillColor: '#60a5fa',
          color: '#60a5fa',
          weight: 1,
          opacity: 0.2,
          fillOpacity: 0.08,
          zIndexOffset: 999,
          interactive: false
        }).addTo(userLocationLayer);
      } else {
        userAccuracyCircle.setLatLng(latLng);
        userAccuracyCircle.setRadius(radius);
      }

      if (!userLocationCentered) {
        map.setView(latLng, 15);
        userLocationCentered = true;
      }
    }

    function startUserLocationTracking() {
      if (!navigator.geolocation) {
        setInfo('Tu navegador no admite geolocalización.');
        return;
      }

      if (userLocationWatchId !== null) {
        return;
      }

      userLocationWatchId = navigator.geolocation.watchPosition(function (pos) {
        updateUserLocationMarker(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
      }, function () {
        setInfo('No se pudo obtener tu ubicación. Permite el acceso a la ubicación del navegador.');
      }, {
        enableHighAccuracy: true,
        maximumAge: 10000,
        timeout: 20000
      });
    }

    if (btnMiUbicacion) {
      btnMiUbicacion.addEventListener('click', function () {
        if (userMarker && userAccuracyCircle) {
          map.setView(userMarker.getLatLng(), Math.max(map.getZoom(), 15));
          return;
        }
        startUserLocationTracking();
      });
    }

    function wireFilters() {
      if (searchInput) {
        searchInput.addEventListener('input', function () {
          render();
        });
      }
      if (estadoSelect) {
        estadoSelect.addEventListener('change', function () {
          render();
        });
      }
      if (fechaInput) {
        fechaInput.addEventListener('change', function () {
          loadPoints();
        });
      }
    }

    wireFilters();
    startUserLocationTracking();

    // Clic sobre el nombre (tooltip) => muestra la tarjeta (delegación global)
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t) return;
      var label = (t.closest) ? t.closest('.mapa-label') : null;
      if (!label) return;
      var pid = label.getAttribute('data-pedido-id');
      if (pid) selectPedido(pid);
    });

    // Clic en foto => ampliar
    var fotoWrap = el('repartidorFotoWrap');
    if (fotoWrap) {
      fotoWrap.addEventListener('click', function () {
        if (!bottomFoto) return;
        var src = bottomFoto.getAttribute('src');
        if (src) openImageViewer(src);
      });
    }

    function buildUrlWithParams() {
      var u = url;
      var params = [];
      if (fechaInput && fechaInput.value) params.push('fecha=' + encodeURIComponent(fechaInput.value));
      if (params.length) u += (u.indexOf('?') === -1 ? '?' : '&') + params.join('&');
      return u;
    }

    function loadPoints() {
      setInfo('Cargando pedidos...');
      fetch(buildUrlWithParams(), {
        credentials: 'same-origin',
        headers: { 'Accept': 'application/json' },
      })
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        })
        .then(function (data) {
          allPuntos = (data && data.puntos) ? data.puntos : [];
          if (!allPuntos.length) {
            setInfo('No hay pedidos pendientes con ubicación registrada.');
            render();
            return;
          }

          render();
        })
        .catch(function () {
          setInfo('No se pudo cargar el mapa de pedidos.');
        });
    }

    // Cargar inicialmente
    loadPoints();
  }

  function iniciarMapa() {
    if (typeof window.sistemaPreventaGoogleMapsWhenReady === 'function') {
      window.sistemaPreventaGoogleMapsWhenReady(init);
    } else {
      init();
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciarMapa);
  } else {
    iniciarMapa();
  }
})();
