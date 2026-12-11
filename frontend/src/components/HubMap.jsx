import { useEffect, useRef } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'

const OPENFREEMAP_BRIGHT_STYLE = 'https://tiles.openfreemap.org/styles/bright'
const ROUTE_SOURCE_ID = 'hubride-route-source'
const ROUTE_HALO_LAYER_ID = 'hubride-route-halo'
const ROUTE_LINE_LAYER_ID = 'hubride-route-line'

function buildMarkerElement({ label, bgColor, ringColor, interactive = false }) {
  const wrapper = document.createElement('div')
  wrapper.className = `flex flex-col items-center select-none ${
    interactive ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'
  }`

  const pill = document.createElement('div')
  pill.textContent = label
  pill.style.backgroundColor = '#FFFFFF'
  pill.style.color = '#1E293B'
  pill.style.border = `1.5px solid ${bgColor}`
  pill.style.borderRadius = '9999px'
  pill.style.padding = '2px 8px'
  pill.style.fontSize = '11px'
  pill.style.fontWeight = '700'
  pill.style.fontFamily = '"Plus Jakarta Sans", sans-serif'
  pill.style.boxShadow = '0 2px 6px rgba(15, 23, 42, 0.16)'
  pill.style.whiteSpace = 'nowrap'
  pill.style.marginBottom = '4px'

  const dot = document.createElement('div')
  dot.style.width = '16px'
  dot.style.height = '16px'
  dot.style.borderRadius = '9999px'
  dot.style.backgroundColor = bgColor
  dot.style.border = '3px solid #FFFFFF'
  dot.style.boxShadow = `0 0 0 3px ${ringColor}, 0 2px 6px rgba(15, 23, 42, 0.25)`

  wrapper.appendChild(pill)
  wrapper.appendChild(dot)
  return wrapper
}

export default function HubMap({
  hub,
  userDrop,
  coPassengerDrop = null,
  routeGeometry = null,
  interactivePin = false,
  onPinChange = null,
  heightClass = 'h-56',
  overlayBadge = null,
}) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const markersRef = useRef([])
  const styleLoadedRef = useRef(false)
  const latestPropsRef = useRef({ hub, userDrop, coPassengerDrop, routeGeometry, interactivePin, onPinChange })

  latestPropsRef.current = { hub, userDrop, coPassengerDrop, routeGeometry, interactivePin, onPinChange }

  useEffect(() => {
    if (!containerRef.current) return

    const initialCenter = hub
      ? [hub.lng, hub.lat]
      : userDrop
        ? [userDrop.lng, userDrop.lat]
        : [81.6584, 21.2414]

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: OPENFREEMAP_BRIGHT_STYLE,
      center: initialCenter,
      zoom: 11.5,
      attributionControl: false,
    })

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')

    map.on('load', () => {
      styleLoadedRef.current = true
      syncMapGraphics()
    })

    map.on('click', (event) => {
      const { interactivePin: canPin, onPinChange: handler } = latestPropsRef.current
      if (!canPin || !handler) return
      handler({
        lat: Number(event.lngLat.lat.toFixed(5)),
        lng: Number(event.lngLat.lng.toFixed(5)),
      })
    })

    mapRef.current = map

    return () => {
      styleLoadedRef.current = false
      markersRef.current.forEach((m) => m.remove())
      markersRef.current = []
      map.remove()
      mapRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function syncMapGraphics() {
    const map = mapRef.current
    if (!map) return

    const {
      hub: currentHub,
      userDrop: dropA,
      coPassengerDrop: dropB,
      routeGeometry: geom,
      interactivePin: canPin,
    } = latestPropsRef.current

    markersRef.current.forEach((m) => m.remove())
    markersRef.current = []

    const bounds = new maplibregl.LngLatBounds()
    let pointCount = 0

    if (currentHub && typeof currentHub.lng === 'number' && typeof currentHub.lat === 'number') {
      const hubEl = buildMarkerElement({
        label: `Hub • ${currentHub.code || 'Pickup'}`,
        bgColor: '#4F46E5',
        ringColor: 'rgba(79, 70, 229, 0.25)',
      })
      const marker = new maplibregl.Marker({ element: hubEl, anchor: 'bottom' })
        .setLngLat([currentHub.lng, currentHub.lat])
        .addTo(map)
      markersRef.current.push(marker)
      bounds.extend([currentHub.lng, currentHub.lat])
      pointCount += 1
    }

    if (dropA && typeof dropA.lng === 'number' && typeof dropA.lat === 'number') {
      const shortName = dropA.name ? dropA.name.split(/[/,]/)[0].trim() : 'Your Drop'
      const dropAEl = buildMarkerElement({
        label: `You • ${shortName.slice(0, 22)}`,
        bgColor: '#0D9488',
        ringColor: 'rgba(13, 148, 136, 0.28)',
        interactive: canPin,
      })
      const marker = new maplibregl.Marker({
        element: dropAEl,
        anchor: 'bottom',
        draggable: canPin,
      })
        .setLngLat([dropA.lng, dropA.lat])
        .addTo(map)

      if (canPin) {
        marker.on('dragend', () => {
          const lngLat = marker.getLngLat()
          const handler = latestPropsRef.current.onPinChange
          if (handler) {
            handler({
              lat: Number(lngLat.lat.toFixed(5)),
              lng: Number(lngLat.lng.toFixed(5)),
            })
          }
        })
      }

      markersRef.current.push(marker)
      bounds.extend([dropA.lng, dropA.lat])
      pointCount += 1
    }

    if (dropB && typeof dropB.lng === 'number' && typeof dropB.lat === 'number') {
      const shortB = dropB.name ? dropB.name.split(/[/,]/)[0].trim() : 'Co-Rider Drop'
      const dropBEl = buildMarkerElement({
        label: `Match • ${shortB.slice(0, 22)}`,
        bgColor: '#F59E0B',
        ringColor: 'rgba(245, 158, 11, 0.30)',
      })
      const marker = new maplibregl.Marker({ element: dropBEl, anchor: 'bottom' })
        .setLngLat([dropB.lng, dropB.lat])
        .addTo(map)
      markersRef.current.push(marker)
      bounds.extend([dropB.lng, dropB.lat])
      pointCount += 1
    }

    if (styleLoadedRef.current && map.isStyleLoaded()) {
      const featureCollection =
        geom && geom.type === 'LineString' && Array.isArray(geom.coordinates)
          ? {
              type: 'FeatureCollection',
              features: [{ type: 'Feature', properties: {}, geometry: geom }],
            }
          : { type: 'FeatureCollection', features: [] }

      if (geom?.coordinates?.length) {
        geom.coordinates.forEach((coord) => bounds.extend(coord))
      }

      const existingSource = map.getSource(ROUTE_SOURCE_ID)
      if (existingSource) {
        existingSource.setData(featureCollection)
      } else {
        map.addSource(ROUTE_SOURCE_ID, {
          type: 'geojson',
          data: featureCollection,
        })

        map.addLayer({
          id: ROUTE_HALO_LAYER_ID,
          type: 'line',
          source: ROUTE_SOURCE_ID,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#5EEAD4',
            'line-width': 9,
            'line-opacity': 0.55,
          },
        })

        map.addLayer({
          id: ROUTE_LINE_LAYER_ID,
          type: 'line',
          source: ROUTE_SOURCE_ID,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#0D9488',
            'line-width': 4.5,
            'line-opacity': 0.95,
          },
        })
      }
    }

    if (pointCount >= 2) {
      map.fitBounds(bounds, {
        padding: { top: 44, right: 38, bottom: 44, left: 38 },
        maxZoom: 14,
        duration: 500,
      })
    } else if (pointCount === 1) {
      const target = dropA || currentHub
      if (target) {
        map.flyTo({ center: [target.lng, target.lat], zoom: 12.6, duration: 400 })
      }
    }
  }

  useEffect(() => {
    syncMapGraphics()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hub, userDrop, coPassengerDrop, routeGeometry])

  return (
    <div className={`relative w-full ${heightClass} rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 shadow-sm`}>
      <div
        ref={containerRef}
        className={`w-full h-full ${interactivePin ? 'cursor-crosshair' : ''}`}
      />
      {overlayBadge && (
        <div className="absolute bottom-2.5 left-2.5 z-10 pointer-events-none">
          {overlayBadge}
        </div>
      )}
    </div>
  )
}
