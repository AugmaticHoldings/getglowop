/* Local repair map. Google Maps with preset keyword searches. */
(function () {
  var mapsPromise = null;
  var KEYWORDS = [
    { id: "computer repair", label: "Computer repair" },
    { id: "laptop repair", label: "Laptop repair" },
    { id: "hardware repair", label: "Hardware repair" },
    { id: "electronics repair", label: "Electronics repair" }
  ];

  function esc(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function milesBetween(a, b) {
    var r = 3958.7613;
    var p1 = a.lat * Math.PI / 180;
    var p2 = b.lat * Math.PI / 180;
    var dp = (b.lat - a.lat) * Math.PI / 180;
    var dl = (b.lng - a.lng) * Math.PI / 180;
    var h = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
    return 2 * r * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function pointOf(loc) {
    if (!loc) return null;
    var lat = typeof loc.lat === "function" ? loc.lat() : loc.lat;
    var lng = typeof loc.lng === "function" ? loc.lng() : (loc.lng != null ? loc.lng : loc.longitude);
    if (lat == null || lng == null) return null;
    return { lat: Number(lat), lng: Number(lng) };
  }

  function loadMaps(key) {
    if (window.google && window.google.maps && window.google.maps.importLibrary) return Promise.resolve();
    if (mapsPromise) return mapsPromise;
    mapsPromise = new Promise(function (resolve, reject) {
      var callback = "glowMapsBoot_" + Date.now();
      window[callback] = function () {
        delete window[callback];
        resolve();
      };
      var script = document.createElement("script");
      script.src = "https://maps.googleapis.com/maps/api/js?key=" + encodeURIComponent(key) +
        "&v=weekly&loading=async&callback=" + callback;
      script.async = true;
      script.onerror = function () {
        mapsPromise = null;
        reject(new Error("Could not load Google Maps."));
      };
      document.head.appendChild(script);
    });
    return mapsPromise;
  }

  function readJson(res) {
    return res.text().then(function (text) {
      try {
        return JSON.parse(text);
      } catch (err) {
        throw new Error("Repair search did not return a result.");
      }
    });
  }

  function mount(hostSelector) {
    var host = typeof hostSelector === "string" ? document.querySelector(hostSelector) : hostSelector;
    if (!host) return;
    if (host._rmMounted) {
      if (host._rmMap && window.google && google.maps && google.maps.event) {
        setTimeout(function () { google.maps.event.trigger(host._rmMap, "resize"); }, 80);
      }
      return;
    }
    host._rmMounted = true;

    var radius = 25;
    var keyword = KEYWORDS[0].id;
    var map = null;
    var info = null;
    var markers = [];
    var markerById = {};
    var lastParams = null;
    var lastDraw = null;
    var mapScheme = "";
    var mapsKey = "";

    function wantedScheme() {
      return document.documentElement.getAttribute("data-theme") === "dark" ? "DARK" : "LIGHT";
    }

    var keywordButtons = KEYWORDS.map(function (item, i) {
      return '<button type="button" class="rm-radius-btn rm-keyword-btn' + (i === 0 ? " is-active" : "") +
        '" data-k="' + esc(item.id) + '">' + esc(item.label) + "</button>";
    }).join("");

    host.innerHTML =
      '<div class="rm-wrap">' +
        '<div class="rm-toolbar">' +
          '<form class="rm-search-form">' +
            '<input type="text" class="rm-input" placeholder="ZIP code or city" aria-label="ZIP code or city" value="" />' +
            '<button type="submit" class="rm-btn rm-btn-primary">Find repair shops</button>' +
          "</form>" +
          '<div class="rm-keywords" role="group" aria-label="Search type">' + keywordButtons + "</div>" +
          '<div class="rm-radii" role="group" aria-label="Search radius">' +
            '<button type="button" class="rm-radius-btn" data-r="10">10 mi</button>' +
            '<button type="button" class="rm-radius-btn is-active" data-r="25">25 mi</button>' +
            '<button type="button" class="rm-radius-btn" data-r="50">50 mi</button>' +
          "</div>" +
          '<button type="button" class="rm-btn rm-btn-ghost rm-geo-btn">Use my location</button>' +
        "</div>" +
        '<p class="rm-status">Search a ZIP code or city. The buttons pick the kind of shop.</p>' +
        '<div class="rm-grid">' +
          '<div class="rm-map-card"><div class="rm-map-el"></div></div>' +
          '<div class="rm-list-card">' +
            '<div class="rm-list-head"><span>Shops</span><span class="rm-count">0 found</span></div>' +
            '<div class="rm-list-body"><div class="rm-empty">Enter a ZIP code or city, or click <strong>Use my location</strong>.</div></div>' +
          "</div>" +
        "</div>" +
      "</div>";

    var form = host.querySelector(".rm-search-form");
    var input = host.querySelector(".rm-input");
    var statusEl = host.querySelector(".rm-status");
    var mapEl = host.querySelector(".rm-map-el");
    var listEl = host.querySelector(".rm-list-body");
    var countEl = host.querySelector(".rm-count");
    var geoBtn = host.querySelector(".rm-geo-btn");

    function setStatus(msg, isErr) {
      statusEl.textContent = msg;
      statusEl.classList.toggle("is-error", !!isErr);
    }

    function ensureMap(center, zoom) {
      return loadMaps(mapsKey).then(function () {
        return Promise.all([
          google.maps.importLibrary("maps"),
          google.maps.importLibrary("core")
        ]);
      }).then(function (libs) {
        var lib = libs[0];
        var scheme = wantedScheme();
        if (map && mapScheme !== scheme) {
          map = null;
          markers = [];
          markerById = {};
          mapEl.replaceChildren();
        }
        if (!map) {
          mapScheme = scheme;
          map = new lib.Map(mapEl, {
            center: center,
            zoom: zoom || 11,
            colorScheme: scheme === "DARK" ? libs[1].ColorScheme.DARK : libs[1].ColorScheme.LIGHT,
            mapTypeControl: false,
            streetViewControl: false,
            fullscreenControl: false,
            clickableIcons: false
          });
          info = new google.maps.InfoWindow();
          host._rmMap = map;
          setTimeout(function () { google.maps.event.trigger(map, "resize"); }, 120);
        } else {
          map.setCenter(center);
          if (zoom) map.setZoom(zoom);
        }
        return map;
      });
    }

    function clearMarkers() {
      markers.forEach(function (m) { m.setMap(null); });
      markers = [];
      markerById = {};
    }

    function selectShop(id) {
      host.querySelectorAll(".rm-shop.is-selected").forEach(function (el) { el.classList.remove("is-selected"); });
      var card = host.querySelector('.rm-shop[data-id="' + CSS.escape(id) + '"]');
      if (card) {
        card.classList.add("is-selected");
        card.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
      var marker = markerById[id];
      if (marker && map) {
        map.panTo(marker.getPosition());
        if (map.getZoom() < 13) map.setZoom(13);
        info.setContent(marker._glowHtml);
        info.open({ map: map, anchor: marker });
      }
    }

    function renderShops(center, label, shops) {
      lastDraw = { center: center, label: label, shops: shops };
      countEl.textContent = shops.length + " found";
      var shownRadius = radius >= 50 ? 31 : radius;
      setStatus(
        shops.length
          ? shops.length + " shops for “" + keyword + "” within " + shownRadius + " mi of " + label + "."
          : "No shops for “" + keyword + "” within " + shownRadius + " mi. Try another search type.",
        false
      );
      var zoom = shownRadius <= 10 ? 12 : shownRadius <= 25 ? 11 : 10;
      ensureMap(center, zoom).then(function () {
        google.maps.event.trigger(map, "resize");
        clearMarkers();
        var bounds = new google.maps.LatLngBounds();
        bounds.extend(center);
        new google.maps.Marker({
          map: map,
          position: center,
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: 7,
            fillColor: "#bff747",
            fillOpacity: 1,
            strokeColor: "#0d130b",
            strokeWeight: 2
          },
          title: label
        });
        shops.forEach(function (s) {
          var html = "<strong>" + esc(s.name) + "</strong>" + contactBlock(s, true);
          var marker = new google.maps.Marker({
            map: map,
            position: { lat: s.lat, lng: s.lng },
            title: s.name
          });
          marker._glowHtml = html;
          marker.addListener("click", function () { selectShop(s.id); });
          markers.push(marker);
          markerById[s.id] = marker;
          bounds.extend({ lat: s.lat, lng: s.lng });
        });
        if (shops.length) map.fitBounds(bounds, 48);
      }).catch(function (err) {
        setStatus(err.message || "Could not draw the map.", true);
      });

      if (!shops.length) {
        listEl.innerHTML = '<div class="rm-empty">No shops for this search. Try another type or a wider radius.</div>';
        return;
      }
      listEl.innerHTML = shops.map(function (s) {
        var rating = s.rating ? (s.rating.toFixed(1) + (s.ratings ? " · " + s.ratings + " reviews" : "")) : "";
        return (
          '<article class="rm-shop" data-id="' + esc(s.id) + '">' +
            '<div class="rm-shop-top">' +
              '<h3 class="rm-shop-name">' + esc(s.name) + "</h3>" +
              '<span class="rm-shop-dist">' + esc(s.distance) + " mi</span>" +
            "</div>" +
            (rating ? '<p class="rm-shop-cat">' + esc(rating) + "</p>" : "") +
            contactBlock(s, false) +
            '<div class="rm-shop-actions"><a class="rm-shop-link" href="' + esc(s.mapsUrl) + '" target="_blank" rel="noopener">Directions</a></div>' +
          "</article>"
        );
      }).join("");
      listEl.querySelectorAll(".rm-shop").forEach(function (card) {
        card.addEventListener("click", function (ev) {
          if (ev.target.closest("a")) return;
          selectShop(card.getAttribute("data-id"));
        });
      });
    }

    function contactRow(label, value, href) {
      var shown = '<span class="is-missing">Not listed</span>';
      if (value) {
        if (!href) shown = esc(value);
        else if (href.indexOf("tel:") === 0) shown = '<a href="' + esc(href) + '">' + esc(value) + "</a>";
        else shown = '<a href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(value) + "</a>";
      }
      return "<div><dt>" + esc(label) + "</dt><dd>" + shown + "</dd></div>";
    }

    function contactBlock(shop, compact) {
      var webLabel = shop.website ? shop.website.replace(/^https?:\/\//, "").replace(/\/$/, "") : "";
      var rows = contactRow("Phone", shop.phone, shop.phone ? "tel:" + shop.phone : "") +
        contactRow("Address", shop.address, "") +
        contactRow("Web", webLabel, shop.website) +
        contactRow("Hours", shop.hours, "");
      if (!compact && shop.openNow) rows += contactRow("Now", shop.openNow, "");
      return '<dl class="rm-contact">' + rows + "</dl>";
    }

    function hoursToday(place) {
      var source = place.currentOpeningHours || place.regularOpeningHours;
      var week = source && source.weekdayDescriptions;
      if (!week || !week.length) return "";
      var day = new Date().getDay();
      var idx = day === 0 ? 6 : day - 1;
      return week[idx] || week[0];
    }

    function openNowLabel(place) {
      var hours = place.currentOpeningHours || place.regularOpeningHours;
      if (!hours || typeof hours.openNow !== "boolean") return "";
      return hours.openNow ? "Open" : "Closed";
    }

    function shopFromPlace(place, center) {
      var pos = pointOf(place.location);
      if (!pos) return null;
      var name = place.displayName && (place.displayName.text || place.displayName);
      return {
        id: String(place.id || name || pos.lat),
        name: String(name || "Repair shop"),
        lat: pos.lat,
        lng: pos.lng,
        distance: milesBetween(center, pos).toFixed(1),
        address: place.formattedAddress || "",
        phone: place.nationalPhoneNumber || place.internationalPhoneNumber || "",
        website: place.websiteURI || "",
        hours: hoursToday(place),
        openNow: openNowLabel(place),
        rating: typeof place.rating === "number" ? place.rating : 0,
        ratings: place.userRatingCount || 0,
        mapsUrl: place.googleMapsURI || ("https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(pos.lat + "," + pos.lng))
      };
    }

    var CONTACT_FIELDS = [
      "nationalPhoneNumber", "internationalPhoneNumber", "websiteURI", "formattedAddress",
      "regularOpeningHours", "currentOpeningHours", "googleMapsURI"
    ];

    function withContact(places) {
      return Promise.all(places.map(function (place) {
        if (!place || typeof place.fetchFields !== "function") return Promise.resolve(place);
        return place.fetchFields({ fields: CONTACT_FIELDS }).then(function () {
          return place;
        }).catch(function (err) {
          console.warn("[repair-map] contact fields unavailable", err && err.message);
          return place;
        });
      }));
    }

    function searchAt(center, label) {
      var meters = Math.min(Math.round(radius * 1609.344), 50000);
      var request = {
        textQuery: keyword,
        fields: [
          "id", "displayName", "location", "formattedAddress", "nationalPhoneNumber",
          "internationalPhoneNumber", "websiteURI", "googleMapsURI", "rating",
          "userRatingCount", "regularOpeningHours", "currentOpeningHours"
        ],
        locationBias: {
          center: { lat: Number(center.lat), lng: Number(center.lng) },
          radius: meters
        },
        maxResultCount: 20,
        region: "us"
      };
      console.info("[repair-map rm-6] Places Text Search", {
        requirement: "searchByText locationRestriction accepts only a rectangle. A circle belongs on locationBias.",
        textQuery: request.textQuery,
        locationBias: request.locationBias
      });
      setStatus("Searching “" + keyword + "” near " + label + "…", false);
      return google.maps.importLibrary("places").then(function (lib) {
        return lib.Place.searchByText(request);
      }).catch(function (err) {
        console.error("[repair-map rm-6] Places Text Search rejected", {
          message: err && err.message,
          textQuery: request.textQuery,
          locationBias: request.locationBias
        });
        throw err;
      }).then(function (res) {
        return withContact((res && res.places) || []);
      }).then(function (places) {
        var shops = places.map(function (place) {
          return shopFromPlace(place, center);
        }).filter(Boolean);
        var miles = meters / 1609.344;
        shops = shops.filter(function (s) { return Number(s.distance) <= miles + 0.2; });
        shops.sort(function (a, b) { return Number(a.distance) - Number(b.distance); });
        console.info("[repair-map rm-6] Places Text Search returned", shops.length, "shops");
        renderShops(center, label, shops);
      });
    }

    function locate(query) {
      return google.maps.importLibrary("places").then(function (lib) {
        return lib.Place.searchByText({
          textQuery: query + ", USA",
          fields: ["location", "formattedAddress", "displayName"],
          maxResultCount: 1,
          region: "us"
        });
      }).then(function (res) {
        var place = res && res.places && res.places[0];
        var pos = place && pointOf(place.location);
        if (!pos) throw new Error("Could not locate " + query + ".");
        var named = place.displayName && (place.displayName.text || place.displayName);
        return { center: pos, label: place.formattedAddress || named || query };
      });
    }

    function run(params) {
      lastParams = params;
      if (!mapsKey) {
        setStatus("Google Maps is not connected on this server yet.", true);
        return;
      }
      loadMaps(mapsKey).then(function () {
        if (params.lat != null && params.lng != null) {
          return searchAt({ lat: Number(params.lat), lng: Number(params.lng) }, "your location");
        }
        return locate(params.q).then(function (found) {
          return searchAt(found.center, found.label);
        });
      }).catch(function (err) {
        console.error("[repair-map] search failed", err);
        setStatus(err && err.message ? err.message : "Could not search Google Maps.", true);
      });
    }

    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var q = (input.value || "").trim();
      if (!q) {
        setStatus("Enter a ZIP code or city.", true);
        return;
      }
      run({ q: q });
    });

    host.querySelectorAll(".rm-keyword-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        host.querySelectorAll(".rm-keyword-btn").forEach(function (b) { b.classList.remove("is-active"); });
        btn.classList.add("is-active");
        keyword = btn.getAttribute("data-k") || KEYWORDS[0].id;
        if (lastParams) run(lastParams);
      });
    });

    host.querySelectorAll(".rm-radii .rm-radius-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        host.querySelectorAll(".rm-radii .rm-radius-btn").forEach(function (b) { b.classList.remove("is-active"); });
        btn.classList.add("is-active");
        radius = parseInt(btn.getAttribute("data-r"), 10) || 25;
        if (lastParams) run(lastParams);
      });
    });

    geoBtn.addEventListener("click", function () {
      if (!navigator.geolocation) {
        setStatus("Location is not available in this browser. Enter a ZIP code or city.", true);
        return;
      }
      if (window.isSecureContext === false) {
        setStatus("Location needs HTTPS (or localhost). Open the site over https:// and try again, or enter a ZIP code or city.", true);
        return;
      }
      var finishOk = function (pos) { run({ lat: pos.coords.latitude, lng: pos.coords.longitude }); };
      var finishErr = function (err, permState) {
        var code = err && typeof err.code === "number" ? err.code : 0;
        if (code === 1) {
          if (permState === "granted") {
            setStatus("This browser window blocked the location handoff — embedded previews and webviews often do. Open the console in Chrome or Edge, or enter a ZIP code or city.", true);
          } else {
            setStatus("Your browser is blocking location for this site. Click the site icon left of the address bar → Location → Allow, then try again. Or enter a ZIP code or city.", true);
          }
        } else if (code === 2) {
          setStatus("This device could not determine a location. On Windows, turn on Settings → Privacy & security → Location, or enter a ZIP code or city.", true);
        } else if (code === 3) {
          setStatus("Location took too long. Try again, or enter a ZIP code or city.", true);
        } else {
          setStatus("Could not get your location. Enter a ZIP code or city.", true);
        }
      };
      var ask = function () {
        geoBtn.disabled = true;
        setStatus("Detecting your location…", false);
        navigator.geolocation.getCurrentPosition(
          function (pos) { geoBtn.disabled = false; finishOk(pos); },
          function (err) {
            geoBtn.disabled = false;
            if (err && err.code === 3) {
              // Browsers on desktop often time out on the first high-accuracy probe; retry once cached/coarse.
              setStatus("Still detecting your location…", false);
              geoBtn.disabled = true;
              navigator.geolocation.getCurrentPosition(
                function (pos) { geoBtn.disabled = false; finishOk(pos); },
                function (err2) { geoBtn.disabled = false; finishErr(err2, permState); },
                { enableHighAccuracy: false, timeout: 25000, maximumAge: 600000 }
              );
              return;
            }
            finishErr(err, permState);
          },
          { enableHighAccuracy: false, timeout: 20000, maximumAge: 300000 }
        );
      };
      var permState = "";
      if (navigator.permissions && typeof navigator.permissions.query === "function") {
        navigator.permissions.query({ name: "geolocation" }).then(function (st) {
          permState = st && st.state ? st.state : "";
          if (permState === "denied") {
            finishErr({ code: 1 }, permState);
            return;
          }
          ask();
        }).catch(function () { ask(); });
      } else {
        ask();
      }
    });

    document.addEventListener("glowops:scheme", function () {
      if (!map || mapScheme === wantedScheme()) return;
      var center = pointOf(map.getCenter()) || { lat: 39.8283, lng: -98.5795 };
      var zoom = map.getZoom() || 4;
      if (lastDraw) {
        renderShops(lastDraw.center, lastDraw.label, lastDraw.shops);
        return;
      }
      ensureMap(center, zoom);
    });

    fetch("/api/maps-config", { headers: { Accept: "application/json" }, credentials: "same-origin" })
      .then(readJson)
      .then(function (cfg) {
        mapsKey = (cfg && cfg.key) || "";
        if (!mapsKey) {
          setStatus("Google Maps is not connected on this server yet.", true);
          return;
        }
        return ensureMap({ lat: 39.8283, lng: -98.5795 }, 4);
      })
      .catch(function (err) {
        setStatus(err.message || "Could not load Google Maps.", true);
      });
  }

  window.GlowRepairMap = { mount: mount };
})();
