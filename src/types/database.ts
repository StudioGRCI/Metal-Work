// Archivo generado automáticamente. No editar a mano.
// Regenerar con: ./scripts/generar-tipos.sh

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  public: {
    Tables: {
      activo_avisos: {
        Row: {
          id: string
          poliza_id: string
          tipo: string
          dias: number | null
          dia_revision: string
          avisados: number
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          poliza_id: string
          tipo: string
          dias?: number | null
          dia_revision: string
          avisados?: number
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          poliza_id?: string
          tipo?: string
          dias?: number | null
          dia_revision?: string
          avisados?: number
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "activo_avisos_poliza_id_fkey"
            columns: ["poliza_id"]
            isOneToOne: false
            referencedRelation: "activo_polizas"
            referencedColumns: ["id"]
          }
        ]
      }
      activo_bajas: {
        Row: {
          id: string
          activo_id: string
          baja_motivo: string
          baja_por: string | null
          baja_en: string
          reactivacion_motivo: string
          reactivado_por: string
          reactivado_en: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          activo_id: string
          baja_motivo: string
          baja_por?: string | null
          baja_en: string
          reactivacion_motivo: string
          reactivado_por: string
          reactivado_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          activo_id?: string
          baja_motivo?: string
          baja_por?: string | null
          baja_en?: string
          reactivacion_motivo?: string
          reactivado_por?: string
          reactivado_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "activo_bajas_activo_id_fkey"
            columns: ["activo_id"]
            isOneToOne: false
            referencedRelation: "activos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activo_bajas_baja_por_fkey"
            columns: ["baja_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activo_bajas_reactivado_por_fkey"
            columns: ["reactivado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      activo_documentos: {
        Row: {
          id: string
          activo_id: string
          transferencia_id: string | null
          tipo: string
          titulo: string
          archivo_ruta: string
          archivo_nombre: string
          archivo_mime: string
          archivo_tamano: number
          subido_por: string
          creado_en: string
          actualizado_en: string
          anulado_en: string | null
          anulado_por: string | null
          motivo_anulacion: string | null
        }
        Insert: {
          id: string
          activo_id: string
          transferencia_id?: string | null
          tipo: string
          titulo: string
          archivo_ruta: string
          archivo_nombre: string
          archivo_mime: string
          archivo_tamano: number
          subido_por: string
          creado_en?: string
          actualizado_en?: string
          anulado_en?: string | null
          anulado_por?: string | null
          motivo_anulacion?: string | null
        }
        Update: {
          id?: string
          activo_id?: string
          transferencia_id?: string | null
          tipo?: string
          titulo?: string
          archivo_ruta?: string
          archivo_nombre?: string
          archivo_mime?: string
          archivo_tamano?: number
          subido_por?: string
          creado_en?: string
          actualizado_en?: string
          anulado_en?: string | null
          anulado_por?: string | null
          motivo_anulacion?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activo_documentos_activo_id_fkey"
            columns: ["activo_id"]
            isOneToOne: false
            referencedRelation: "activos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activo_documentos_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activo_documentos_subido_por_fkey"
            columns: ["subido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activo_documentos_transferencia_id_fkey"
            columns: ["transferencia_id"]
            isOneToOne: false
            referencedRelation: "activo_transferencias"
            referencedColumns: ["id"]
          }
        ]
      }
      activo_pagos: {
        Row: {
          id: string
          activo_id: string
          poliza_id: string | null
          transferencia_id: string | null
          concepto: string
          fecha: string
          monto: number
          moneda: string
          descripcion: string | null
          comprobante_ruta: string
          comprobante_nombre: string
          comprobante_mime: string
          comprobante_tamano: number
          registrado_por: string
          creado_en: string
          actualizado_en: string
          anulado_en: string | null
          anulado_por: string | null
          motivo_anulacion: string | null
          cancela: boolean
        }
        Insert: {
          id: string
          activo_id: string
          poliza_id?: string | null
          transferencia_id?: string | null
          concepto: string
          fecha: string
          monto: number
          moneda: string
          descripcion?: string | null
          comprobante_ruta: string
          comprobante_nombre: string
          comprobante_mime: string
          comprobante_tamano: number
          registrado_por: string
          creado_en?: string
          actualizado_en?: string
          anulado_en?: string | null
          anulado_por?: string | null
          motivo_anulacion?: string | null
          cancela?: boolean
        }
        Update: {
          id?: string
          activo_id?: string
          poliza_id?: string | null
          transferencia_id?: string | null
          concepto?: string
          fecha?: string
          monto?: number
          moneda?: string
          descripcion?: string | null
          comprobante_ruta?: string
          comprobante_nombre?: string
          comprobante_mime?: string
          comprobante_tamano?: number
          registrado_por?: string
          creado_en?: string
          actualizado_en?: string
          anulado_en?: string | null
          anulado_por?: string | null
          motivo_anulacion?: string | null
          cancela?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "activo_pagos_activo_id_fkey"
            columns: ["activo_id"]
            isOneToOne: false
            referencedRelation: "activos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activo_pagos_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activo_pagos_poliza_id_fkey"
            columns: ["poliza_id"]
            isOneToOne: false
            referencedRelation: "activo_polizas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activo_pagos_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activo_pagos_transferencia_id_fkey"
            columns: ["transferencia_id"]
            isOneToOne: false
            referencedRelation: "activo_transferencias"
            referencedColumns: ["id"]
          }
        ]
      }
      activo_polizas: {
        Row: {
          id: string
          activo_id: string
          tipo: string
          aseguradora: string
          numero: string | null
          vigente_desde: string
          vigente_hasta: string
          monto: number | null
          moneda: string | null
          documento_ruta: string | null
          documento_nombre: string | null
          documento_mime: string | null
          documento_tamano: number | null
          registrada_por: string
          creado_en: string
          actualizado_en: string
          anulada_en: string | null
          anulada_por: string | null
          motivo_anulacion: string | null
        }
        Insert: {
          id: string
          activo_id: string
          tipo: string
          aseguradora: string
          numero?: string | null
          vigente_desde: string
          vigente_hasta: string
          monto?: number | null
          moneda?: string | null
          documento_ruta?: string | null
          documento_nombre?: string | null
          documento_mime?: string | null
          documento_tamano?: number | null
          registrada_por: string
          creado_en?: string
          actualizado_en?: string
          anulada_en?: string | null
          anulada_por?: string | null
          motivo_anulacion?: string | null
        }
        Update: {
          id?: string
          activo_id?: string
          tipo?: string
          aseguradora?: string
          numero?: string | null
          vigente_desde?: string
          vigente_hasta?: string
          monto?: number | null
          moneda?: string | null
          documento_ruta?: string | null
          documento_nombre?: string | null
          documento_mime?: string | null
          documento_tamano?: number | null
          registrada_por?: string
          creado_en?: string
          actualizado_en?: string
          anulada_en?: string | null
          anulada_por?: string | null
          motivo_anulacion?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activo_polizas_activo_id_fkey"
            columns: ["activo_id"]
            isOneToOne: false
            referencedRelation: "activos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activo_polizas_anulada_por_fkey"
            columns: ["anulada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activo_polizas_registrada_por_fkey"
            columns: ["registrada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      activo_transferencias: {
        Row: {
          id: string
          activo_id: string
          tipo: string
          fecha: string
          adquirente: string
          adquirente_documento: string | null
          monto: number | null
          moneda: string | null
          notaria: string | null
          notas: string | null
          registrada_por: string
          creado_en: string
          actualizado_en: string
          anulada_en: string | null
          anulada_por: string | null
          motivo_anulacion: string | null
        }
        Insert: {
          id: string
          activo_id: string
          tipo: string
          fecha: string
          adquirente: string
          adquirente_documento?: string | null
          monto?: number | null
          moneda?: string | null
          notaria?: string | null
          notas?: string | null
          registrada_por: string
          creado_en?: string
          actualizado_en?: string
          anulada_en?: string | null
          anulada_por?: string | null
          motivo_anulacion?: string | null
        }
        Update: {
          id?: string
          activo_id?: string
          tipo?: string
          fecha?: string
          adquirente?: string
          adquirente_documento?: string | null
          monto?: number | null
          moneda?: string | null
          notaria?: string | null
          notas?: string | null
          registrada_por?: string
          creado_en?: string
          actualizado_en?: string
          anulada_en?: string | null
          anulada_por?: string | null
          motivo_anulacion?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activo_transferencias_activo_id_fkey"
            columns: ["activo_id"]
            isOneToOne: false
            referencedRelation: "activos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activo_transferencias_anulada_por_fkey"
            columns: ["anulada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activo_transferencias_registrada_por_fkey"
            columns: ["registrada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      activos: {
        Row: {
          id: string
          tipo: string
          descripcion: string
          marca: string | null
          modelo: string | null
          anio: number | null
          color: string | null
          placa: string | null
          vin: string | null
          numero_motor: string | null
          fecha_adquisicion: string | null
          valor_adquisicion: number | null
          moneda: string | null
          a_cargo_de: string | null
          notas: string | null
          estado: string
          baja_motivo: string | null
          baja_por: string | null
          baja_en: string | null
          creado_por: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id: string
          tipo?: string
          descripcion: string
          marca?: string | null
          modelo?: string | null
          anio?: number | null
          color?: string | null
          placa?: string | null
          vin?: string | null
          numero_motor?: string | null
          fecha_adquisicion?: string | null
          valor_adquisicion?: number | null
          moneda?: string | null
          a_cargo_de?: string | null
          notas?: string | null
          estado?: string
          baja_motivo?: string | null
          baja_por?: string | null
          baja_en?: string | null
          creado_por: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          tipo?: string
          descripcion?: string
          marca?: string | null
          modelo?: string | null
          anio?: number | null
          color?: string | null
          placa?: string | null
          vin?: string | null
          numero_motor?: string | null
          fecha_adquisicion?: string | null
          valor_adquisicion?: number | null
          moneda?: string | null
          a_cargo_de?: string | null
          notas?: string | null
          estado?: string
          baja_motivo?: string | null
          baja_por?: string | null
          baja_en?: string | null
          creado_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "activos_baja_por_fkey"
            columns: ["baja_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activos_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      adquisiciones: {
        Row: {
          id: string
          orden_id: string | null
          orden_compra_id: string | null
          documento_compra_id: string | null
          unidad_id: string | null
          ruta_storage: string | null
          tipo: string
          proveedor: string
          numero_documento: string
          fecha_emision: string
          fecha_vencimiento: string
          moneda: string
          total: number
          condicion_pago: string
          estado: string
          observacion: string
          registrado_por: string
          creado_en: string
          actualizado_en: string
          lectura_fuente: string | null
          lectura_total: number | null
          lectura_moneda: string | null
          lectura_numero: string | null
          lectura_ordenes: string[] | null
          lectura_en: string | null
          ruc_proveedor: string | null
          anulada_en: string | null
          anulada_por: string | null
          motivo_anulacion: string | null
        }
        Insert: {
          id?: string
          orden_id?: string | null
          orden_compra_id?: string | null
          documento_compra_id?: string | null
          unidad_id?: string | null
          ruta_storage?: string | null
          tipo: string
          proveedor: string
          numero_documento: string
          fecha_emision: string
          fecha_vencimiento: string
          moneda: string
          total: number
          condicion_pago: string
          estado?: string
          observacion?: string
          registrado_por?: string
          creado_en?: string
          actualizado_en?: string
          lectura_fuente?: string | null
          lectura_total?: number | null
          lectura_moneda?: string | null
          lectura_numero?: string | null
          lectura_ordenes?: string[] | null
          lectura_en?: string | null
          ruc_proveedor?: string | null
          anulada_en?: string | null
          anulada_por?: string | null
          motivo_anulacion?: string | null
        }
        Update: {
          id?: string
          orden_id?: string | null
          orden_compra_id?: string | null
          documento_compra_id?: string | null
          unidad_id?: string | null
          ruta_storage?: string | null
          tipo?: string
          proveedor?: string
          numero_documento?: string
          fecha_emision?: string
          fecha_vencimiento?: string
          moneda?: string
          total?: number
          condicion_pago?: string
          estado?: string
          observacion?: string
          registrado_por?: string
          creado_en?: string
          actualizado_en?: string
          lectura_fuente?: string | null
          lectura_total?: number | null
          lectura_moneda?: string | null
          lectura_numero?: string | null
          lectura_ordenes?: string[] | null
          lectura_en?: string | null
          ruc_proveedor?: string | null
          anulada_en?: string | null
          anulada_por?: string | null
          motivo_anulacion?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "adquisiciones_anulada_por_fkey"
            columns: ["anulada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "adquisiciones_documento_compra_id_fkey"
            columns: ["documento_compra_id"]
            isOneToOne: false
            referencedRelation: "documentos_compra_material"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "adquisiciones_orden_compra_id_fkey"
            columns: ["orden_compra_id"]
            isOneToOne: false
            referencedRelation: "ordenes_compra_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "adquisiciones_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "adquisiciones_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "adquisiciones_unidad_id_fkey"
            columns: ["unidad_id"]
            isOneToOne: false
            referencedRelation: "unidades"
            referencedColumns: ["id"]
          }
        ]
      }
      adquisiciones_ordenes_compra: {
        Row: {
          id: string
          adquisicion_id: string
          orden_compra_id: string
          creado_en: string
          actualizado_en: string
          quitada_en: string | null
          quitada_por: string | null
          parcial: boolean
        }
        Insert: {
          id?: string
          adquisicion_id: string
          orden_compra_id: string
          creado_en?: string
          actualizado_en?: string
          quitada_en?: string | null
          quitada_por?: string | null
          parcial?: boolean
        }
        Update: {
          id?: string
          adquisicion_id?: string
          orden_compra_id?: string
          creado_en?: string
          actualizado_en?: string
          quitada_en?: string | null
          quitada_por?: string | null
          parcial?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "adquisiciones_ordenes_compra_adquisicion_id_fkey"
            columns: ["adquisicion_id"]
            isOneToOne: false
            referencedRelation: "adquisiciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "adquisiciones_ordenes_compra_orden_compra_id_fkey"
            columns: ["orden_compra_id"]
            isOneToOne: false
            referencedRelation: "ordenes_compra_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "adquisiciones_ordenes_compra_quitada_por_fkey"
            columns: ["quitada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      aparatos_de_avisos: {
        Row: {
          id: string
          usuario_id: string
          endpoint: string
          p256dh: string
          auth: string
          aparato: string | null
          activado_en: string
          ultimo_intento_en: string | null
          ultimo_envio_en: string | null
          ultimo_error: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          usuario_id: string
          endpoint: string
          p256dh: string
          auth: string
          aparato?: string | null
          activado_en?: string
          ultimo_intento_en?: string | null
          ultimo_envio_en?: string | null
          ultimo_error?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          usuario_id?: string
          endpoint?: string
          p256dh?: string
          auth?: string
          aparato?: string | null
          activado_en?: string
          ultimo_intento_en?: string | null
          ultimo_envio_en?: string | null
          ultimo_error?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "aparatos_de_avisos_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      area_objetivos: {
        Row: {
          id: string
          area_id: string
          tipo: string
          descripcion: string
          indicador: string | null
          meta: number | null
          unidad: string | null
          sentido: string | null
          peso: number | null
          orden: number
          vigente_desde: string
          retirado_desde: string | null
          motivo_retiro: string | null
          retirado_por: string | null
          retirado_en: string | null
          registrado_por: string
          registrado_en: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id: string
          area_id: string
          tipo: string
          descripcion: string
          indicador?: string | null
          meta?: number | null
          unidad?: string | null
          sentido?: string | null
          peso?: number | null
          orden?: number
          vigente_desde: string
          retirado_desde?: string | null
          motivo_retiro?: string | null
          retirado_por?: string | null
          retirado_en?: string | null
          registrado_por?: string
          registrado_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          area_id?: string
          tipo?: string
          descripcion?: string
          indicador?: string | null
          meta?: number | null
          unidad?: string | null
          sentido?: string | null
          peso?: number | null
          orden?: number
          vigente_desde?: string
          retirado_desde?: string | null
          motivo_retiro?: string | null
          retirado_por?: string | null
          retirado_en?: string | null
          registrado_por?: string
          registrado_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "area_objetivos_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "area_objetivos_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "area_objetivos_retirado_por_fkey"
            columns: ["retirado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      areas: {
        Row: {
          id: string
          codigo: string
          nombre: string
          encargado: string | null
          orden_secuencia: number
          activo: boolean
          creado_en: string
          actualizado_en: string
          jefe_id: string | null
          requerimiento: string | null
          es_oficina: boolean
          llevada_por_id: string | null
          jefe_heredado: boolean
          reporta_por: string
        }
        Insert: {
          id?: string
          codigo: string
          nombre: string
          encargado?: string | null
          orden_secuencia: number
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
          jefe_id?: string | null
          requerimiento?: string | null
          es_oficina?: boolean
          llevada_por_id?: string | null
          jefe_heredado?: boolean
          reporta_por?: string
        }
        Update: {
          id?: string
          codigo?: string
          nombre?: string
          encargado?: string | null
          orden_secuencia?: number
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
          jefe_id?: string | null
          requerimiento?: string | null
          es_oficina?: boolean
          llevada_por_id?: string | null
          jefe_heredado?: boolean
          reporta_por?: string
        }
        Relationships: [
          {
            foreignKeyName: "areas_jefe_id_fkey"
            columns: ["jefe_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "areas_llevada_por_id_fkey"
            columns: ["llevada_por_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          }
        ]
      }
      asistencias: {
        Row: {
          id: string
          trabajador_id: string
          fecha: string
          tipo: string
          marcado_en: string
          hora: string
          tardanza_minutos: number
          descuento: number
          observacion: string | null
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
          es_tardanza: boolean
          tardanza_justificada_por: string | null
          tardanza_justificada_en: string | null
        }
        Insert: {
          id?: string
          trabajador_id: string
          fecha: string
          tipo: string
          marcado_en?: string
          hora: string
          tardanza_minutos?: number
          descuento?: number
          observacion?: string | null
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          es_tardanza?: boolean
          tardanza_justificada_por?: string | null
          tardanza_justificada_en?: string | null
        }
        Update: {
          id?: string
          trabajador_id?: string
          fecha?: string
          tipo?: string
          marcado_en?: string
          hora?: string
          tardanza_minutos?: number
          descuento?: number
          observacion?: string | null
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          es_tardanza?: boolean
          tardanza_justificada_por?: string | null
          tardanza_justificada_en?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "asistencias_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asistencias_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asistencias_tardanza_justificada_por_fkey"
            columns: ["tardanza_justificada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asistencias_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          }
        ]
      }
      asistencias_por_confirmar: {
        Row: {
          id: string
          persona_id: string
          fecha: string
          tipo: string
          marcado_en: string
          hora: string
          observacion: string | null
          registrado_por: string
          asistencia_id: string | null
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          persona_id: string
          fecha: string
          tipo: string
          marcado_en?: string
          hora: string
          observacion?: string | null
          registrado_por?: string
          asistencia_id?: string | null
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          persona_id?: string
          fecha?: string
          tipo?: string
          marcado_en?: string
          hora?: string
          observacion?: string | null
          registrado_por?: string
          asistencia_id?: string | null
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "asistencias_por_confirmar_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asistencias_por_confirmar_asistencia_id_fkey"
            columns: ["asistencia_id"]
            isOneToOne: false
            referencedRelation: "asistencias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asistencias_por_confirmar_persona_id_fkey"
            columns: ["persona_id"]
            isOneToOne: false
            referencedRelation: "personas_por_confirmar"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asistencias_por_confirmar_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      audit_log: {
        Row: {
          id: number
          tabla: string
          registro_id: string | null
          accion: Database["public"]["Enums"]["accion_auditoria"]
          datos_antes: Json | null
          datos_despues: Json | null
          campos_modificados: string[] | null
          usuario_id: string | null
          creado_en: string
        }
        Insert: {
          id?: number
          tabla: string
          registro_id?: string | null
          accion: Database["public"]["Enums"]["accion_auditoria"]
          datos_antes?: Json | null
          datos_despues?: Json | null
          campos_modificados?: string[] | null
          usuario_id?: string | null
          creado_en?: string
        }
        Update: {
          id?: number
          tabla?: string
          registro_id?: string | null
          accion?: Database["public"]["Enums"]["accion_auditoria"]
          datos_antes?: Json | null
          datos_despues?: Json | null
          campos_modificados?: string[] | null
          usuario_id?: string | null
          creado_en?: string
        }
        Relationships: []
      }
      averia_fotos: {
        Row: {
          id: string
          averia_id: string
          orden: number
          ruta: string
          mime_type: string
          tamano_bytes: number
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          averia_id: string
          orden: number
          ruta: string
          mime_type: string
          tamano_bytes: number
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          averia_id?: string
          orden?: number
          ruta?: string
          mime_type?: string
          tamano_bytes?: number
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "averia_fotos_averia_id_fkey"
            columns: ["averia_id"]
            isOneToOne: false
            referencedRelation: "averias"
            referencedColumns: ["id"]
          }
        ]
      }
      averia_pasos: {
        Row: {
          id: string
          averia_id: string
          paso: string
          hecho_por: string
          hecho_en: string
          texto: string | null
          horas_parado: number | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          averia_id: string
          paso: string
          hecho_por: string
          hecho_en?: string
          texto?: string | null
          horas_parado?: number | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          averia_id?: string
          paso?: string
          hecho_por?: string
          hecho_en?: string
          texto?: string | null
          horas_parado?: number | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "averia_pasos_averia_id_fkey"
            columns: ["averia_id"]
            isOneToOne: false
            referencedRelation: "averias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "averia_pasos_hecho_por_fkey"
            columns: ["hecho_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      averia_requerimientos: {
        Row: {
          id: string
          averia_id: string
          requerimiento_id: string
          nota: string
          enlazado_por: string
          enlazado_en: string
          quitado_por: string | null
          quitado_en: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          averia_id: string
          requerimiento_id: string
          nota: string
          enlazado_por: string
          enlazado_en?: string
          quitado_por?: string | null
          quitado_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          averia_id?: string
          requerimiento_id?: string
          nota?: string
          enlazado_por?: string
          enlazado_en?: string
          quitado_por?: string | null
          quitado_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "averia_requerimientos_averia_id_fkey"
            columns: ["averia_id"]
            isOneToOne: false
            referencedRelation: "averias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "averia_requerimientos_enlazado_por_fkey"
            columns: ["enlazado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "averia_requerimientos_quitado_por_fkey"
            columns: ["quitado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "averia_requerimientos_requerimiento_id_fkey"
            columns: ["requerimiento_id"]
            isOneToOne: false
            referencedRelation: "requerimientos"
            referencedColumns: ["id"]
          }
        ]
      }
      averias: {
        Row: {
          id: string
          numero: string
          equipo_id: string | null
          tipo: string
          detiene_trabajo: boolean
          riesgo_personas: boolean
          descripcion: string
          area_id: string | null
          estado: string
          paro_el_equipo: boolean
          equipo_estado_antes: string | null
          equipo_nota_antes: string | null
          equipo_parado_desde: string | null
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
          diagnostico: string | null
          atendida_por: string | null
          atendida_en: string | null
          trabajo_hecho: string | null
          horas_parado: number | null
          cerrada_por: string | null
          cerrada_en: string | null
          confirmada_en: string | null
          nota_de_quien_reporto: string | null
          veces_reabierta: number
          reabierta_en: string | null
          diagnostico_por: string | null
          diagnostico_en: string | null
          paro_al_reportar: boolean
          equipo_por_confirmar: string | null
          equipo_confirmado_en: string | null
          equipo_confirmado_por: string | null
        }
        Insert: {
          id?: string
          numero: string
          equipo_id?: string | null
          tipo: string
          detiene_trabajo?: boolean
          riesgo_personas: boolean
          descripcion: string
          area_id?: string | null
          estado?: string
          paro_el_equipo?: boolean
          equipo_estado_antes?: string | null
          equipo_nota_antes?: string | null
          equipo_parado_desde?: string | null
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          diagnostico?: string | null
          atendida_por?: string | null
          atendida_en?: string | null
          trabajo_hecho?: string | null
          horas_parado?: number | null
          cerrada_por?: string | null
          cerrada_en?: string | null
          confirmada_en?: string | null
          nota_de_quien_reporto?: string | null
          veces_reabierta?: number
          reabierta_en?: string | null
          diagnostico_por?: string | null
          diagnostico_en?: string | null
          paro_al_reportar?: boolean
          equipo_por_confirmar?: string | null
          equipo_confirmado_en?: string | null
          equipo_confirmado_por?: string | null
        }
        Update: {
          id?: string
          numero?: string
          equipo_id?: string | null
          tipo?: string
          detiene_trabajo?: boolean
          riesgo_personas?: boolean
          descripcion?: string
          area_id?: string | null
          estado?: string
          paro_el_equipo?: boolean
          equipo_estado_antes?: string | null
          equipo_nota_antes?: string | null
          equipo_parado_desde?: string | null
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          diagnostico?: string | null
          atendida_por?: string | null
          atendida_en?: string | null
          trabajo_hecho?: string | null
          horas_parado?: number | null
          cerrada_por?: string | null
          cerrada_en?: string | null
          confirmada_en?: string | null
          nota_de_quien_reporto?: string | null
          veces_reabierta?: number
          reabierta_en?: string | null
          diagnostico_por?: string | null
          diagnostico_en?: string | null
          paro_al_reportar?: boolean
          equipo_por_confirmar?: string | null
          equipo_confirmado_en?: string | null
          equipo_confirmado_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "averias_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "averias_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "averias_atendida_por_fkey"
            columns: ["atendida_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "averias_cerrada_por_fkey"
            columns: ["cerrada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "averias_diagnostico_por_fkey"
            columns: ["diagnostico_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "averias_equipo_confirmado_por_fkey"
            columns: ["equipo_confirmado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "averias_equipo_id_fkey"
            columns: ["equipo_id"]
            isOneToOne: false
            referencedRelation: "equipos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "averias_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      caja_movimientos_reconocidos: {
        Row: {
          id: string
          movimiento_id: string
          origen: string
          origen_id: string
          monto: number
          detalle: string
          operacion: string | null
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          movimiento_id: string
          origen: string
          origen_id: string
          monto: number
          detalle: string
          operacion?: string | null
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          movimiento_id?: string
          origen?: string
          origen_id?: string
          monto?: number
          detalle?: string
          operacion?: string | null
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "caja_movimientos_reconocidos_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caja_movimientos_reconocidos_movimiento_id_fkey"
            columns: ["movimiento_id"]
            isOneToOne: false
            referencedRelation: "movimientos_caja"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caja_movimientos_reconocidos_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      cajas: {
        Row: {
          id: string
          nombre: string
          tipo: string
          banco: string | null
          moneda: string
          saldo_inicial: number
          fecha_inicio: string
          activa: boolean
          creado_por: string
          creado_en: string
          actualizado_en: string
          apertura_ruta: string | null
        }
        Insert: {
          id?: string
          nombre: string
          tipo: string
          banco?: string | null
          moneda: string
          saldo_inicial: number
          fecha_inicio: string
          activa?: boolean
          creado_por?: string
          creado_en?: string
          actualizado_en?: string
          apertura_ruta?: string | null
        }
        Update: {
          id?: string
          nombre?: string
          tipo?: string
          banco?: string | null
          moneda?: string
          saldo_inicial?: number
          fecha_inicio?: string
          activa?: boolean
          creado_por?: string
          creado_en?: string
          actualizado_en?: string
          apertura_ruta?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cajas_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      calidad_fotos: {
        Row: {
          id: string
          inspeccion_id: string
          paso_id: string | null
          orden: number
          ruta: string
          mime_type: string
          tamano_bytes: number
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          inspeccion_id: string
          paso_id?: string | null
          orden: number
          ruta: string
          mime_type: string
          tamano_bytes: number
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          inspeccion_id?: string
          paso_id?: string | null
          orden?: number
          ruta?: string
          mime_type?: string
          tamano_bytes?: number
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "calidad_fotos_inspeccion_id_fkey"
            columns: ["inspeccion_id"]
            isOneToOne: false
            referencedRelation: "calidad_inspecciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calidad_fotos_paso_id_fkey"
            columns: ["paso_id"]
            isOneToOne: false
            referencedRelation: "calidad_inspeccion_pasos"
            referencedColumns: ["id"]
          }
        ]
      }
      calidad_inspeccion_pasos: {
        Row: {
          id: string
          inspeccion_id: string
          tipo: string
          nota: string | null
          registrado_por: string
          avisado: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          inspeccion_id: string
          tipo: string
          nota?: string | null
          registrado_por?: string
          avisado?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          inspeccion_id?: string
          tipo?: string
          nota?: string | null
          registrado_por?: string
          avisado?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "calidad_inspeccion_pasos_inspeccion_id_fkey"
            columns: ["inspeccion_id"]
            isOneToOne: false
            referencedRelation: "calidad_inspecciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calidad_inspeccion_pasos_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      calidad_inspecciones: {
        Row: {
          id: string
          codigo_interno: string
          codigo_etapa_id: string | null
          area_id: string
          resultado: string
          observacion: string | null
          estado: string
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          codigo_interno: string
          codigo_etapa_id?: string | null
          area_id: string
          resultado: string
          observacion?: string | null
          estado: string
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          codigo_interno?: string
          codigo_etapa_id?: string | null
          area_id?: string
          resultado?: string
          observacion?: string | null
          estado?: string
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "calidad_inspecciones_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calidad_inspecciones_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calidad_inspecciones_codigo_etapa_id_fkey"
            columns: ["codigo_etapa_id"]
            isOneToOne: false
            referencedRelation: "codigo_etapas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calidad_inspecciones_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      catalogo_almacen_fuente: {
        Row: {
          fila_excel: number
          material_id: string
          codigo_original: string
          descripcion_original: string
          familia_original: string
          subfamilia_original: string | null
          proveedor_original: string | null
          creado_en: string
        }
        Insert: {
          fila_excel: number
          material_id: string
          codigo_original: string
          descripcion_original: string
          familia_original: string
          subfamilia_original?: string | null
          proveedor_original?: string | null
          creado_en?: string
        }
        Update: {
          fila_excel?: number
          material_id?: string
          codigo_original?: string
          descripcion_original?: string
          familia_original?: string
          subfamilia_original?: string | null
          proveedor_original?: string | null
          creado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "catalogo_almacen_fuente_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          }
        ]
      }
      categorias_material: {
        Row: {
          id: string
          codigo: string
          nombre: string
          descripcion: string | null
          categoria_padre_id: string | null
          cuenta_contable: string | null
          orden_visual: number
          activo: boolean
          creado_en: string
          actualizado_en: string
          almacen: string | null
        }
        Insert: {
          id?: string
          codigo: string
          nombre: string
          descripcion?: string | null
          categoria_padre_id?: string | null
          cuenta_contable?: string | null
          orden_visual?: number
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
          almacen?: string | null
        }
        Update: {
          id?: string
          codigo?: string
          nombre?: string
          descripcion?: string | null
          categoria_padre_id?: string | null
          cuenta_contable?: string | null
          orden_visual?: number
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
          almacen?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "categorias_material_categoria_padre_id_fkey"
            columns: ["categoria_padre_id"]
            isOneToOne: false
            referencedRelation: "categorias_material"
            referencedColumns: ["id"]
          }
        ]
      }
      cierres_caja: {
        Row: {
          id: string
          caja_id: string
          fecha: string
          saldo_inicial: number
          ingresos: number
          egresos: number
          saldo_final: number
          saldo_banco: number
          diferencia: number | null
          observaciones: string | null
          cerrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
          captura_ruta: string | null
        }
        Insert: {
          id?: string
          caja_id: string
          fecha: string
          saldo_inicial: number
          ingresos: number
          egresos: number
          saldo_final: number
          saldo_banco: number
          observaciones?: string | null
          cerrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          captura_ruta?: string | null
        }
        Update: {
          id?: string
          caja_id?: string
          fecha?: string
          saldo_inicial?: number
          ingresos?: number
          egresos?: number
          saldo_final?: number
          saldo_banco?: number
          observaciones?: string | null
          cerrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          captura_ruta?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cierres_caja_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cierres_caja_caja_id_fkey"
            columns: ["caja_id"]
            isOneToOne: false
            referencedRelation: "cajas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cierres_caja_cerrado_por_fkey"
            columns: ["cerrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      clientes: {
        Row: {
          id: string
          tipo_documento: Database["public"]["Enums"]["tipo_documento_cliente"]
          numero_documento: string
          razon_social: string
          nombre_comercial: string | null
          direccion_fiscal: string | null
          distrito: string | null
          provincia: string | null
          departamento: string | null
          telefono: string | null
          correo: string | null
          web: string | null
          condicion_pago_dias: number
          linea_credito: number
          moneda_preferida: Database["public"]["Enums"]["moneda"]
          retiene_detraccion: boolean
          porcentaje_detraccion: number
          vendedor_id: string | null
          observaciones: string | null
          activo: boolean
          creado_en: string
          actualizado_en: string
          creado_por: string | null
        }
        Insert: {
          id?: string
          tipo_documento?: Database["public"]["Enums"]["tipo_documento_cliente"]
          numero_documento: string
          razon_social: string
          nombre_comercial?: string | null
          direccion_fiscal?: string | null
          distrito?: string | null
          provincia?: string | null
          departamento?: string | null
          telefono?: string | null
          correo?: string | null
          web?: string | null
          condicion_pago_dias?: number
          linea_credito?: number
          moneda_preferida?: Database["public"]["Enums"]["moneda"]
          retiene_detraccion?: boolean
          porcentaje_detraccion?: number
          vendedor_id?: string | null
          observaciones?: string | null
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
          creado_por?: string | null
        }
        Update: {
          id?: string
          tipo_documento?: Database["public"]["Enums"]["tipo_documento_cliente"]
          numero_documento?: string
          razon_social?: string
          nombre_comercial?: string | null
          direccion_fiscal?: string | null
          distrito?: string | null
          provincia?: string | null
          departamento?: string | null
          telefono?: string | null
          correo?: string | null
          web?: string | null
          condicion_pago_dias?: number
          linea_credito?: number
          moneda_preferida?: Database["public"]["Enums"]["moneda"]
          retiene_detraccion?: boolean
          porcentaje_detraccion?: number
          vendedor_id?: string | null
          observaciones?: string | null
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
          creado_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clientes_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clientes_vendedor_id_fkey"
            columns: ["vendedor_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      clientes_regla_clasificacion: {
        Row: {
          id: string
          unica: boolean
          umbral_frecuente: number
          meses: number
          actualizado_por: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          unica?: boolean
          umbral_frecuente?: number
          meses?: number
          actualizado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          unica?: boolean
          umbral_frecuente?: number
          meses?: number
          actualizado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "clientes_regla_clasificacion_actualizado_por_fkey"
            columns: ["actualizado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      cobros_factura_venta: {
        Row: {
          id: string
          factura_id: string
          fecha: string
          moneda: string
          monto: number
          cancela: boolean
          operacion: string | null
          archivo_ruta: string
          archivo_mime: string
          archivo_tamano: number
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          factura_id: string
          fecha: string
          moneda: string
          monto: number
          cancela?: boolean
          operacion?: string | null
          archivo_ruta: string
          archivo_mime: string
          archivo_tamano: number
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          factura_id?: string
          fecha?: string
          moneda?: string
          monto?: number
          cancela?: boolean
          operacion?: string | null
          archivo_ruta?: string
          archivo_mime?: string
          archivo_tamano?: number
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "cobros_factura_venta_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cobros_factura_venta_factura_id_fkey"
            columns: ["factura_id"]
            isOneToOne: false
            referencedRelation: "facturas_venta"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cobros_factura_venta_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      cobros_ot: {
        Row: {
          id: string
          cuenta_id: string
          fecha: string
          monto: number
          referencia: string
          registrado_por: string
          creado_en: string
        }
        Insert: {
          id?: string
          cuenta_id: string
          fecha: string
          monto: number
          referencia: string
          registrado_por?: string
          creado_en?: string
        }
        Update: {
          id?: string
          cuenta_id?: string
          fecha?: string
          monto?: number
          referencia?: string
          registrado_por?: string
          creado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "cobros_ot_cuenta_id_fkey"
            columns: ["cuenta_id"]
            isOneToOne: false
            referencedRelation: "cuentas_cobrar_ot"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cobros_ot_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      codigo_actividades: {
        Row: {
          id: string
          codigo_interno: string
          area_id: string | null
          descripcion: string
          plano_id: string | null
          subcontrato_id: string | null
          creado_por: string
          creado_en: string
          actualizado_en: string
          etapa_id: string | null
        }
        Insert: {
          id?: string
          codigo_interno: string
          area_id?: string | null
          descripcion: string
          plano_id?: string | null
          subcontrato_id?: string | null
          creado_por?: string
          creado_en?: string
          actualizado_en?: string
          etapa_id?: string | null
        }
        Update: {
          id?: string
          codigo_interno?: string
          area_id?: string | null
          descripcion?: string
          plano_id?: string | null
          subcontrato_id?: string | null
          creado_por?: string
          creado_en?: string
          actualizado_en?: string
          etapa_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "codigo_actividades_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_actividades_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_actividades_etapa_id_fkey"
            columns: ["etapa_id"]
            isOneToOne: false
            referencedRelation: "codigo_etapas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_actividades_plano_id_fkey"
            columns: ["plano_id"]
            isOneToOne: false
            referencedRelation: "codigo_planos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_actividades_subcontrato_id_fkey"
            columns: ["subcontrato_id"]
            isOneToOne: false
            referencedRelation: "subcontratos"
            referencedColumns: ["id"]
          }
        ]
      }
      codigo_areas_que_no_lleva: {
        Row: {
          id: string
          codigo_interno: string
          area_id: string
          motivo: string
          marcada_por: string | null
          marcada_en: string
          quitada_por: string | null
          quitada_en: string | null
          quitada_sola: boolean
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          codigo_interno: string
          area_id: string
          motivo: string
          marcada_por?: string | null
          marcada_en?: string
          quitada_por?: string | null
          quitada_en?: string | null
          quitada_sola?: boolean
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          codigo_interno?: string
          area_id?: string
          motivo?: string
          marcada_por?: string | null
          marcada_en?: string
          quitada_por?: string | null
          quitada_en?: string | null
          quitada_sola?: boolean
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "codigo_areas_que_no_lleva_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_areas_que_no_lleva_marcada_por_fkey"
            columns: ["marcada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_areas_que_no_lleva_quitada_por_fkey"
            columns: ["quitada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      codigo_dxf: {
        Row: {
          id: string
          codigo_interno: string
          descripcion: string
          nombre_archivo: string
          ruta: string
          tamano_bytes: number
          subido_por: string
          subido_en: string
          quitado_en: string | null
          quitado_por: string | null
          actualizado_en: string
          envio: string
        }
        Insert: {
          id: string
          codigo_interno: string
          descripcion: string
          nombre_archivo: string
          ruta: string
          tamano_bytes: number
          subido_por?: string
          subido_en?: string
          quitado_en?: string | null
          quitado_por?: string | null
          actualizado_en?: string
          envio: string
        }
        Update: {
          id?: string
          codigo_interno?: string
          descripcion?: string
          nombre_archivo?: string
          ruta?: string
          tamano_bytes?: number
          subido_por?: string
          subido_en?: string
          quitado_en?: string | null
          quitado_por?: string | null
          actualizado_en?: string
          envio?: string
        }
        Relationships: [
          {
            foreignKeyName: "codigo_dxf_quitado_por_fkey"
            columns: ["quitado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_dxf_subido_por_fkey"
            columns: ["subido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      codigo_etapa_cambios_de_fecha: {
        Row: {
          id: string
          etapa_id: string
          inicio_antes: string | null
          inicio_despues: string | null
          fin_antes: string | null
          fin_despues: string | null
          motivo: string
          cambiado_por: string | null
          cambiado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          etapa_id: string
          inicio_antes?: string | null
          inicio_despues?: string | null
          fin_antes?: string | null
          fin_despues?: string | null
          motivo: string
          cambiado_por?: string | null
          cambiado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          etapa_id?: string
          inicio_antes?: string | null
          inicio_despues?: string | null
          fin_antes?: string | null
          fin_despues?: string | null
          motivo?: string
          cambiado_por?: string | null
          cambiado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "codigo_etapa_cambios_de_fecha_cambiado_por_fkey"
            columns: ["cambiado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_etapa_cambios_de_fecha_etapa_id_fkey"
            columns: ["etapa_id"]
            isOneToOne: false
            referencedRelation: "codigo_etapas"
            referencedColumns: ["id"]
          }
        ]
      }
      codigo_etapa_planos: {
        Row: {
          id: string
          etapa_id: string
          plano_id: string
          soltado_en: string | null
          creado_por: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          etapa_id: string
          plano_id: string
          soltado_en?: string | null
          creado_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          etapa_id?: string
          plano_id?: string
          soltado_en?: string | null
          creado_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "codigo_etapa_planos_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_etapa_planos_etapa_id_fkey"
            columns: ["etapa_id"]
            isOneToOne: false
            referencedRelation: "codigo_etapas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_etapa_planos_plano_id_fkey"
            columns: ["plano_id"]
            isOneToOne: false
            referencedRelation: "codigo_planos"
            referencedColumns: ["id"]
          }
        ]
      }
      codigo_etapas: {
        Row: {
          id: string
          codigo_interno: string
          orden: number
          nombre: string
          area_id: string | null
          inicio_plan: string | null
          fin_plan: string | null
          inicio_real: string | null
          fin_real: string | null
          nota: string | null
          creado_por: string
          creado_en: string
          actualizado_por: string | null
          quitada_en: string | null
          quitada_por: string | null
          actualizado_en: string
          padre_id: string | null
          de_area: boolean
          fin_plan_inicial: string | null
          inicio_real_del_reporte: boolean
          fin_real_del_reporte: boolean
          por_confirmar: boolean
          confirmada_en: string | null
          confirmada_por: string | null
          plazo_no_ampliado_en: string | null
          plazo_no_ampliado_por: string | null
          plazo_no_ampliado_motivo: string | null
        }
        Insert: {
          id?: string
          codigo_interno: string
          orden: number
          nombre: string
          area_id?: string | null
          inicio_plan?: string | null
          fin_plan?: string | null
          inicio_real?: string | null
          fin_real?: string | null
          nota?: string | null
          creado_por?: string
          creado_en?: string
          actualizado_por?: string | null
          quitada_en?: string | null
          quitada_por?: string | null
          actualizado_en?: string
          padre_id?: string | null
          de_area?: boolean
          fin_plan_inicial?: string | null
          inicio_real_del_reporte?: boolean
          fin_real_del_reporte?: boolean
          por_confirmar?: boolean
          confirmada_en?: string | null
          confirmada_por?: string | null
          plazo_no_ampliado_en?: string | null
          plazo_no_ampliado_por?: string | null
          plazo_no_ampliado_motivo?: string | null
        }
        Update: {
          id?: string
          codigo_interno?: string
          orden?: number
          nombre?: string
          area_id?: string | null
          inicio_plan?: string | null
          fin_plan?: string | null
          inicio_real?: string | null
          fin_real?: string | null
          nota?: string | null
          creado_por?: string
          creado_en?: string
          actualizado_por?: string | null
          quitada_en?: string | null
          quitada_por?: string | null
          actualizado_en?: string
          padre_id?: string | null
          de_area?: boolean
          fin_plan_inicial?: string | null
          inicio_real_del_reporte?: boolean
          fin_real_del_reporte?: boolean
          por_confirmar?: boolean
          confirmada_en?: string | null
          confirmada_por?: string | null
          plazo_no_ampliado_en?: string | null
          plazo_no_ampliado_por?: string | null
          plazo_no_ampliado_motivo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "codigo_etapas_actualizado_por_fkey"
            columns: ["actualizado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_etapas_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_etapas_confirmada_por_fkey"
            columns: ["confirmada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_etapas_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_etapas_padre_id_fkey"
            columns: ["padre_id"]
            isOneToOne: false
            referencedRelation: "codigo_etapas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_etapas_plazo_no_ampliado_por_fkey"
            columns: ["plazo_no_ampliado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_etapas_quitada_por_fkey"
            columns: ["quitada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      codigo_imagenes: {
        Row: {
          id: string
          codigo_interno: string
          ruta: string
          mime_type: string
          tamano_bytes: number
          pdf_ruta: string | null
          pdf_bytes: number | null
          subida_por: string | null
          subida_en: string
          quitada_por: string | null
          quitada_en: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          codigo_interno: string
          ruta: string
          mime_type: string
          tamano_bytes: number
          pdf_ruta?: string | null
          pdf_bytes?: number | null
          subida_por?: string | null
          subida_en?: string
          quitada_por?: string | null
          quitada_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          codigo_interno?: string
          ruta?: string
          mime_type?: string
          tamano_bytes?: number
          pdf_ruta?: string | null
          pdf_bytes?: number | null
          subida_por?: string | null
          subida_en?: string
          quitada_por?: string | null
          quitada_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "codigo_imagenes_quitada_por_fkey"
            columns: ["quitada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_imagenes_subida_por_fkey"
            columns: ["subida_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      codigo_interno_cierres: {
        Row: {
          id: string
          codigo: string
          costo_pen: number
          precio_neto_pen: number | null
          margen_pen: number | null
          margen_pct: number | null
          por_fuente: Json
          observacion: string | null
          cerrado_por: string
          cerrado_en: string
          reabierto_por: string | null
          reabierto_en: string | null
          motivo_reapertura: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          codigo: string
          costo_pen: number
          precio_neto_pen?: number | null
          margen_pen?: number | null
          margen_pct?: number | null
          por_fuente: Json
          observacion?: string | null
          cerrado_por?: string
          cerrado_en?: string
          reabierto_por?: string | null
          reabierto_en?: string | null
          motivo_reapertura?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          codigo?: string
          costo_pen?: number
          precio_neto_pen?: number | null
          margen_pen?: number | null
          margen_pct?: number | null
          por_fuente?: Json
          observacion?: string | null
          cerrado_por?: string
          cerrado_en?: string
          reabierto_por?: string | null
          reabierto_en?: string | null
          motivo_reapertura?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "codigo_interno_cierres_cerrado_por_fkey"
            columns: ["cerrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_interno_cierres_reabierto_por_fkey"
            columns: ["reabierto_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      codigo_materiales: {
        Row: {
          id: string
          codigo_interno: string
          material_id: string
          cantidad: number
          plano_id: string | null
          observacion: string | null
          creado_por: string
          creado_en: string
          actualizado_por: string | null
          quitado_en: string | null
          quitado_por: string | null
          actualizado_en: string
        }
        Insert: {
          id?: string
          codigo_interno: string
          material_id: string
          cantidad: number
          plano_id?: string | null
          observacion?: string | null
          creado_por?: string
          creado_en?: string
          actualizado_por?: string | null
          quitado_en?: string | null
          quitado_por?: string | null
          actualizado_en?: string
        }
        Update: {
          id?: string
          codigo_interno?: string
          material_id?: string
          cantidad?: number
          plano_id?: string | null
          observacion?: string | null
          creado_por?: string
          creado_en?: string
          actualizado_por?: string | null
          quitado_en?: string | null
          quitado_por?: string | null
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "codigo_materiales_actualizado_por_fkey"
            columns: ["actualizado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_materiales_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_materiales_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_materiales_plano_fkey"
            columns: ["plano_id", "codigo_interno"]
            isOneToOne: false
            referencedRelation: "codigo_planos"
            referencedColumns: ["id", "codigo_interno"]
          },
          {
            foreignKeyName: "codigo_materiales_quitado_por_fkey"
            columns: ["quitado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      codigo_plano_revisiones: {
        Row: {
          id: string
          plano_id: string
          revision: number
          nombre_archivo: string
          ruta: string
          tamano_bytes: number
          cambios: string | null
          subido_por: string
          subido_en: string
          recibido_por: string | null
          recibido_en: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id: string
          plano_id: string
          revision: number
          nombre_archivo: string
          ruta: string
          tamano_bytes: number
          cambios?: string | null
          subido_por?: string
          subido_en?: string
          recibido_por?: string | null
          recibido_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          plano_id?: string
          revision?: number
          nombre_archivo?: string
          ruta?: string
          tamano_bytes?: number
          cambios?: string | null
          subido_por?: string
          subido_en?: string
          recibido_por?: string | null
          recibido_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "codigo_plano_revisiones_plano_id_fkey"
            columns: ["plano_id"]
            isOneToOne: false
            referencedRelation: "codigo_planos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_plano_revisiones_recibido_por_fkey"
            columns: ["recibido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_plano_revisiones_subido_por_fkey"
            columns: ["subido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      codigo_planos: {
        Row: {
          id: string
          codigo_interno: string
          numero: string
          nombre: string
          area_id: string
          observacion: string | null
          creado_por: string
          creado_en: string
          anulado_en: string | null
          anulado_por: string | null
          motivo_anulacion: string | null
          actualizado_en: string
          peso: number | null
        }
        Insert: {
          id?: string
          codigo_interno: string
          numero: string
          nombre: string
          area_id: string
          observacion?: string | null
          creado_por?: string
          creado_en?: string
          anulado_en?: string | null
          anulado_por?: string | null
          motivo_anulacion?: string | null
          actualizado_en?: string
          peso?: number | null
        }
        Update: {
          id?: string
          codigo_interno?: string
          numero?: string
          nombre?: string
          area_id?: string
          observacion?: string | null
          creado_por?: string
          creado_en?: string
          anulado_en?: string | null
          anulado_por?: string | null
          motivo_anulacion?: string | null
          actualizado_en?: string
          peso?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "codigo_planos_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_planos_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "codigo_planos_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      compras_pagadas_fuera_confirmadas: {
        Row: {
          id: string
          orden_compra_id: string
          ya_pagada: boolean
          pago_id: string | null
          nota: string
          confirmada_por: string
          confirmada_en: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_compra_id: string
          ya_pagada: boolean
          pago_id?: string | null
          nota: string
          confirmada_por: string
          confirmada_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_compra_id?: string
          ya_pagada?: boolean
          pago_id?: string | null
          nota?: string
          confirmada_por?: string
          confirmada_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "compras_pagadas_fuera_confirmadas_confirmada_por_fkey"
            columns: ["confirmada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compras_pagadas_fuera_confirmadas_orden_compra_id_fkey"
            columns: ["orden_compra_id"]
            isOneToOne: true
            referencedRelation: "ordenes_compra_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compras_pagadas_fuera_confirmadas_pago_id_fkey"
            columns: ["pago_id"]
            isOneToOne: false
            referencedRelation: "pagos_orden_compra"
            referencedColumns: ["id"]
          }
        ]
      }
      conceptos_gasto_general: {
        Row: {
          codigo: string
          nombre: string
          grupo: string
          tasa_sugerida: number | null
          orden: number
          activo: boolean
          actualizado_en: string
        }
        Insert: {
          codigo: string
          nombre: string
          grupo: string
          tasa_sugerida?: number | null
          orden: number
          activo?: boolean
          actualizado_en?: string
        }
        Update: {
          codigo?: string
          nombre?: string
          grupo?: string
          tasa_sugerida?: number | null
          orden?: number
          activo?: boolean
          actualizado_en?: string
        }
        Relationships: []
      }
      conformidad_salidas: {
        Row: {
          id: string
          movimiento_id: string
          requerimiento_id: string
          requerimiento_linea_id: string
          tipo: string
          cantidad_recibida: number | null
          nota: string
          registrado_por: string
          registrado_en: string
          respuesta: string | null
          atendido_por: string | null
          atendido_en: string | null
          actualizado_en: string
        }
        Insert: {
          id?: string
          movimiento_id: string
          requerimiento_id: string
          requerimiento_linea_id: string
          tipo: string
          cantidad_recibida?: number | null
          nota: string
          registrado_por: string
          registrado_en?: string
          respuesta?: string | null
          atendido_por?: string | null
          atendido_en?: string | null
          actualizado_en?: string
        }
        Update: {
          id?: string
          movimiento_id?: string
          requerimiento_id?: string
          requerimiento_linea_id?: string
          tipo?: string
          cantidad_recibida?: number | null
          nota?: string
          registrado_por?: string
          registrado_en?: string
          respuesta?: string | null
          atendido_por?: string | null
          atendido_en?: string | null
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "conformidad_salidas_atendido_por_fkey"
            columns: ["atendido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conformidad_salidas_movimiento_id_fkey"
            columns: ["movimiento_id"]
            isOneToOne: false
            referencedRelation: "movimientos_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conformidad_salidas_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conformidad_salidas_requerimiento_id_fkey"
            columns: ["requerimiento_id"]
            isOneToOne: false
            referencedRelation: "requerimientos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conformidad_salidas_requerimiento_linea_id_fkey"
            columns: ["requerimiento_linea_id"]
            isOneToOne: false
            referencedRelation: "requerimiento_lineas"
            referencedColumns: ["id"]
          }
        ]
      }
      contactos_cliente: {
        Row: {
          id: string
          cliente_id: string
          nombre: string
          cargo: string | null
          telefono: string | null
          correo: string | null
          es_principal: boolean
          observaciones: string | null
          activo: boolean
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          cliente_id: string
          nombre: string
          cargo?: string | null
          telefono?: string | null
          correo?: string | null
          es_principal?: boolean
          observaciones?: string | null
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          cliente_id?: string
          nombre?: string
          cargo?: string | null
          telefono?: string | null
          correo?: string | null
          es_principal?: boolean
          observaciones?: string | null
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "contactos_cliente_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          }
        ]
      }
      conteos_inventario: {
        Row: {
          id: string
          material_id: string
          cantidad_fisica: number
          ajuste: number
          motivo: string
          registrado_por: string
          registrado_en: string
          lote_id: string | null
          clase: string
          saldo_antes: number | null
        }
        Insert: {
          id: string
          material_id: string
          cantidad_fisica: number
          ajuste: number
          motivo: string
          registrado_por: string
          registrado_en?: string
          lote_id?: string | null
          clase?: string
          saldo_antes?: number | null
        }
        Update: {
          id?: string
          material_id?: string
          cantidad_fisica?: number
          ajuste?: number
          motivo?: string
          registrado_por?: string
          registrado_en?: string
          lote_id?: string | null
          clase?: string
          saldo_antes?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "conteos_inventario_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conteos_inventario_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      control_vehicular_items: {
        Row: {
          codigo: string
          categoria: string
          nombre: string
          orden: number
          actualizado_en: string
        }
        Insert: {
          codigo: string
          categoria: string
          nombre: string
          orden: number
          actualizado_en?: string
        }
        Update: {
          codigo?: string
          categoria?: string
          nombre?: string
          orden?: number
          actualizado_en?: string
        }
        Relationships: []
      }
      correcciones: {
        Row: {
          id: string
          documento: string
          documento_id: string
          numero: string
          motivo: string
          antes: Json
          despues: Json
          justificante_ruta: string | null
          justificante_nombre: string | null
          justificante_mime: string | null
          justificante_tamano: number | null
          corregido_por: string
          corregido_en: string
          actualizado_en: string
          huella_del_envio: string | null
        }
        Insert: {
          id?: string
          documento: string
          documento_id: string
          numero: string
          motivo: string
          antes: Json
          despues: Json
          justificante_ruta?: string | null
          justificante_nombre?: string | null
          justificante_mime?: string | null
          justificante_tamano?: number | null
          corregido_por: string
          corregido_en?: string
          actualizado_en?: string
          huella_del_envio?: string | null
        }
        Update: {
          id?: string
          documento?: string
          documento_id?: string
          numero?: string
          motivo?: string
          antes?: Json
          despues?: Json
          justificante_ruta?: string | null
          justificante_nombre?: string | null
          justificante_mime?: string | null
          justificante_tamano?: number | null
          corregido_por?: string
          corregido_en?: string
          actualizado_en?: string
          huella_del_envio?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "correcciones_corregido_por_fkey"
            columns: ["corregido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      cotizaciones_pdf: {
        Row: {
          id: string
          numero: string
          cliente_id: string
          tipo_carroceria_id: string
          estado: Database["public"]["Enums"]["estado_cotizacion_pdf"]
          observacion: string | null
          revisado_por: string | null
          revisado_en: string | null
          nombre_archivo: string
          ruta_storage: string
          mime_type: string | null
          tamano_bytes: number | null
          registrado_por: string | null
          creado_en: string
          actualizado_en: string
          version: number
          archivo_subido_en: string
          monto_venta: number | null
          moneda: Database["public"]["Enums"]["moneda"] | null
          motivo_anulacion: string | null
          anulado_por: string | null
          anulado_en: string | null
          motivo_correccion: string | null
          cantidad_unidades: number
          archivada_en: string | null
          archivada_por: string | null
          motivo_archivo: string | null
          forma_pago: string | null
        }
        Insert: {
          id?: string
          numero: string
          cliente_id: string
          tipo_carroceria_id: string
          estado?: Database["public"]["Enums"]["estado_cotizacion_pdf"]
          observacion?: string | null
          revisado_por?: string | null
          revisado_en?: string | null
          nombre_archivo: string
          ruta_storage: string
          mime_type?: string | null
          tamano_bytes?: number | null
          registrado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          version?: number
          archivo_subido_en?: string
          monto_venta?: number | null
          moneda?: Database["public"]["Enums"]["moneda"] | null
          motivo_anulacion?: string | null
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_correccion?: string | null
          cantidad_unidades?: number
          archivada_en?: string | null
          archivada_por?: string | null
          motivo_archivo?: string | null
          forma_pago?: string | null
        }
        Update: {
          id?: string
          numero?: string
          cliente_id?: string
          tipo_carroceria_id?: string
          estado?: Database["public"]["Enums"]["estado_cotizacion_pdf"]
          observacion?: string | null
          revisado_por?: string | null
          revisado_en?: string | null
          nombre_archivo?: string
          ruta_storage?: string
          mime_type?: string | null
          tamano_bytes?: number | null
          registrado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          version?: number
          archivo_subido_en?: string
          monto_venta?: number | null
          moneda?: Database["public"]["Enums"]["moneda"] | null
          motivo_anulacion?: string | null
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_correccion?: string | null
          cantidad_unidades?: number
          archivada_en?: string | null
          archivada_por?: string | null
          motivo_archivo?: string | null
          forma_pago?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cotizaciones_pdf_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotizaciones_pdf_archivada_por_fkey"
            columns: ["archivada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotizaciones_pdf_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotizaciones_pdf_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotizaciones_pdf_revisado_por_fkey"
            columns: ["revisado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotizaciones_pdf_tipo_carroceria_id_fkey"
            columns: ["tipo_carroceria_id"]
            isOneToOne: false
            referencedRelation: "tipos_carroceria"
            referencedColumns: ["id"]
          }
        ]
      }
      cotizaciones_pdf_igv: {
        Row: {
          id: string
          cotizacion_id: string
          version: number
          incluye_igv: boolean
          confirmado_por: string
          confirmado_en: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          cotizacion_id: string
          version: number
          incluye_igv: boolean
          confirmado_por?: string
          confirmado_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          cotizacion_id?: string
          version?: number
          incluye_igv?: boolean
          confirmado_por?: string
          confirmado_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "cotizaciones_pdf_igv_confirmado_por_fkey"
            columns: ["confirmado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotizaciones_pdf_igv_cotizacion_id_fkey"
            columns: ["cotizacion_id"]
            isOneToOne: true
            referencedRelation: "cotizaciones_pdf"
            referencedColumns: ["id"]
          }
        ]
      }
      cotizaciones_pdf_liberaciones_tesoreria: {
        Row: {
          id: string
          cotizacion_pdf_id: string
          liberado_por: string
          liberado_en: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          cotizacion_pdf_id: string
          liberado_por?: string
          liberado_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          cotizacion_pdf_id?: string
          liberado_por?: string
          liberado_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "cotizaciones_pdf_liberaciones_tesoreria_cotizacion_pdf_id_fkey"
            columns: ["cotizacion_pdf_id"]
            isOneToOne: true
            referencedRelation: "cotizaciones_pdf"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotizaciones_pdf_liberaciones_tesoreria_liberado_por_fkey"
            columns: ["liberado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      cotizaciones_pdf_observaciones_tesoreria: {
        Row: {
          id: string
          cotizacion_pdf_id: string
          observacion: string
          registrado_por: string
          creado_en: string
        }
        Insert: {
          id?: string
          cotizacion_pdf_id: string
          observacion: string
          registrado_por?: string
          creado_en?: string
        }
        Update: {
          id?: string
          cotizacion_pdf_id?: string
          observacion?: string
          registrado_por?: string
          creado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "cotizaciones_pdf_observaciones_tesoreria_cotizacion_pdf_id_fkey"
            columns: ["cotizacion_pdf_id"]
            isOneToOne: false
            referencedRelation: "cotizaciones_pdf"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotizaciones_pdf_observaciones_tesoreria_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      cotizaciones_pdf_versiones: {
        Row: {
          id: string
          cotizacion_id: string
          version: number
          nombre_archivo: string
          ruta_storage: string
          mime_type: string | null
          tamano_bytes: number | null
          subido_en: string
          observacion: string
          rechazado_por: string | null
          rechazado_en: string | null
          creado_en: string
          actualizado_en: string
          estado_al_archivar: string
          monto_venta: number | null
          moneda: Database["public"]["Enums"]["moneda"] | null
          incluye_igv: boolean | null
          forma_pago: string | null
          tipo_carroceria_id: string | null
          cantidad_unidades: number | null
        }
        Insert: {
          id?: string
          cotizacion_id: string
          version: number
          nombre_archivo: string
          ruta_storage: string
          mime_type?: string | null
          tamano_bytes?: number | null
          subido_en: string
          observacion: string
          rechazado_por?: string | null
          rechazado_en?: string | null
          creado_en?: string
          actualizado_en?: string
          estado_al_archivar?: string
          monto_venta?: number | null
          moneda?: Database["public"]["Enums"]["moneda"] | null
          incluye_igv?: boolean | null
          forma_pago?: string | null
          tipo_carroceria_id?: string | null
          cantidad_unidades?: number | null
        }
        Update: {
          id?: string
          cotizacion_id?: string
          version?: number
          nombre_archivo?: string
          ruta_storage?: string
          mime_type?: string | null
          tamano_bytes?: number | null
          subido_en?: string
          observacion?: string
          rechazado_por?: string | null
          rechazado_en?: string | null
          creado_en?: string
          actualizado_en?: string
          estado_al_archivar?: string
          monto_venta?: number | null
          moneda?: Database["public"]["Enums"]["moneda"] | null
          incluye_igv?: boolean | null
          forma_pago?: string | null
          tipo_carroceria_id?: string | null
          cantidad_unidades?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "cotizaciones_pdf_versiones_cotizacion_id_fkey"
            columns: ["cotizacion_id"]
            isOneToOne: false
            referencedRelation: "cotizaciones_pdf"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotizaciones_pdf_versiones_rechazado_por_fkey"
            columns: ["rechazado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotizaciones_pdf_versiones_tipo_carroceria_id_fkey"
            columns: ["tipo_carroceria_id"]
            isOneToOne: false
            referencedRelation: "tipos_carroceria"
            referencedColumns: ["id"]
          }
        ]
      }
      cuentas_cobrar_ot: {
        Row: {
          id: string
          orden_id: string
          numero_documento: string
          fecha_emision: string
          fecha_vencimiento: string
          moneda: string
          total: number
          observacion: string
          registrado_por: string
          creado_en: string
        }
        Insert: {
          id?: string
          orden_id: string
          numero_documento: string
          fecha_emision: string
          fecha_vencimiento: string
          moneda: string
          total: number
          observacion?: string
          registrado_por?: string
          creado_en?: string
        }
        Update: {
          id?: string
          orden_id?: string
          numero_documento?: string
          fecha_emision?: string
          fecha_vencimiento?: string
          moneda?: string
          total?: number
          observacion?: string
          registrado_por?: string
          creado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "cuentas_cobrar_ot_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cuentas_cobrar_ot_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      descuentos_del_pago: {
        Row: {
          id: string
          trabajador_id: string
          concepto: string
          fecha: string
          horas: number | null
          tardanzas: number | null
          porcentaje: number | null
          regla_cada: number | null
          regla_porcentaje: number | null
          base: number
          monto: number
          detalle: string
          planilla_persona_id: string | null
          oficina_pago_id: string | null
          registrado_por: string
          creado_en: string
          actualizado_en: string
          rxh_personal_id: string | null
        }
        Insert: {
          id?: string
          trabajador_id: string
          concepto: string
          fecha: string
          horas?: number | null
          tardanzas?: number | null
          porcentaje?: number | null
          regla_cada?: number | null
          regla_porcentaje?: number | null
          base: number
          monto: number
          detalle: string
          planilla_persona_id?: string | null
          oficina_pago_id?: string | null
          registrado_por?: string
          creado_en?: string
          actualizado_en?: string
          rxh_personal_id?: string | null
        }
        Update: {
          id?: string
          trabajador_id?: string
          concepto?: string
          fecha?: string
          horas?: number | null
          tardanzas?: number | null
          porcentaje?: number | null
          regla_cada?: number | null
          regla_porcentaje?: number | null
          base?: number
          monto?: number
          detalle?: string
          planilla_persona_id?: string | null
          oficina_pago_id?: string | null
          registrado_por?: string
          creado_en?: string
          actualizado_en?: string
          rxh_personal_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "descuentos_del_pago_oficina_pago_id_fkey"
            columns: ["oficina_pago_id"]
            isOneToOne: false
            referencedRelation: "oficina_pagos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "descuentos_del_pago_planilla_persona_id_fkey"
            columns: ["planilla_persona_id"]
            isOneToOne: false
            referencedRelation: "planilla_diaria_personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "descuentos_del_pago_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "descuentos_del_pago_rxh_personal_id_fkey"
            columns: ["rxh_personal_id"]
            isOneToOne: false
            referencedRelation: "rxh_personal"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "descuentos_del_pago_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          }
        ]
      }
      detracciones_servicio: {
        Row: {
          codigo: string
          descripcion: string
          porcentaje: number
          monto_minimo: number
          ejemplos: string
          base_legal: string
          orden: number
          activo: boolean
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          codigo: string
          descripcion: string
          porcentaje: number
          monto_minimo: number
          ejemplos: string
          base_legal: string
          orden: number
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          codigo?: string
          descripcion?: string
          porcentaje?: number
          monto_minimo?: number
          ejemplos?: string
          base_legal?: string
          orden?: number
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: []
      }
      devoluciones_orden_compra: {
        Row: {
          id: string
          orden_compra_id: string
          fecha: string
          moneda: string
          monto: number
          operacion: string | null
          deja_pagada: boolean
          archivo_ruta: string
          archivo_mime: string
          archivo_tamano: number
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_compra_id: string
          fecha: string
          moneda: string
          monto: number
          operacion?: string | null
          deja_pagada?: boolean
          archivo_ruta: string
          archivo_mime: string
          archivo_tamano: number
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_compra_id?: string
          fecha?: string
          moneda?: string
          monto?: number
          operacion?: string | null
          deja_pagada?: boolean
          archivo_ruta?: string
          archivo_mime?: string
          archivo_tamano?: number
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "devoluciones_orden_compra_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devoluciones_orden_compra_orden_compra_id_fkey"
            columns: ["orden_compra_id"]
            isOneToOne: false
            referencedRelation: "ordenes_compra_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devoluciones_orden_compra_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      dias_de_taller_anteriores: {
        Row: {
          hasta: string
          dias: number[]
          cambiado_en: string
        }
        Insert: {
          hasta: string
          dias: number[]
          cambiado_en?: string
        }
        Update: {
          hasta?: string
          dias?: number[]
          cambiado_en?: string
        }
        Relationships: []
      }
      diseno_entregas_planos: {
        Row: {
          id: string
          semana_inicio: string
          orden_id: string
          integrante_id: string
          tipo_plano: string
          n_planos: number
          n_piezas: number
          fecha_entrega: string | null
          estado: string
          entregado_a: string[]
          creado_por: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          semana_inicio: string
          orden_id: string
          integrante_id: string
          tipo_plano: string
          n_planos: number
          n_piezas?: number
          fecha_entrega?: string | null
          estado?: string
          entregado_a?: string[]
          creado_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          semana_inicio?: string
          orden_id?: string
          integrante_id?: string
          tipo_plano?: string
          n_planos?: number
          n_piezas?: number
          fecha_entrega?: string | null
          estado?: string
          entregado_a?: string[]
          creado_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "diseno_entregas_planos_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diseno_entregas_planos_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_diseno_entrega_integrante_orden"
            columns: ["integrante_id", "orden_id"]
            isOneToOne: false
            referencedRelation: "ot_equipo_diseno"
            referencedColumns: ["id", "orden_id"]
          }
        ]
      }
      diseno_evaluaciones: {
        Row: {
          id: string
          evaluado_nombre: string
          puesto: string
          fecha_ingreso: string | null
          fecha_evaluacion: string
          respuestas: number[]
          comentarios: string
          evaluador_id: string
          creado_en: string
          area_servicio: string
          evaluador_nombre: string | null
          evaluador_cargo: string | null
          estado: string
          enviada_en: string | null
          observacion: string | null
          observada_por: string | null
          observada_en: string | null
          recibida_por: string | null
          recibida_en: string | null
          actualizado_en: string
          trabajador_id: string | null
        }
        Insert: {
          id?: string
          evaluado_nombre: string
          puesto: string
          fecha_ingreso?: string | null
          fecha_evaluacion: string
          respuestas: number[]
          comentarios?: string
          evaluador_id?: string
          creado_en?: string
          area_servicio?: string
          evaluador_nombre?: string | null
          evaluador_cargo?: string | null
          estado?: string
          enviada_en?: string | null
          observacion?: string | null
          observada_por?: string | null
          observada_en?: string | null
          recibida_por?: string | null
          recibida_en?: string | null
          actualizado_en?: string
          trabajador_id?: string | null
        }
        Update: {
          id?: string
          evaluado_nombre?: string
          puesto?: string
          fecha_ingreso?: string | null
          fecha_evaluacion?: string
          respuestas?: number[]
          comentarios?: string
          evaluador_id?: string
          creado_en?: string
          area_servicio?: string
          evaluador_nombre?: string | null
          evaluador_cargo?: string | null
          estado?: string
          enviada_en?: string | null
          observacion?: string | null
          observada_por?: string | null
          observada_en?: string | null
          recibida_por?: string | null
          recibida_en?: string | null
          actualizado_en?: string
          trabajador_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "diseno_evaluaciones_evaluador_id_fkey"
            columns: ["evaluador_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diseno_evaluaciones_observada_por_fkey"
            columns: ["observada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diseno_evaluaciones_recibida_por_fkey"
            columns: ["recibida_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diseno_evaluaciones_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          }
        ]
      }
      diseno_informes: {
        Row: {
          id: string
          semana_inicio: string
          responsable: string
          resumen: string
          incidencias: string
          acciones: string
          no_conformidades: string
          indicadores: string
          plan_siguiente: string
          conclusiones: string
          creado_por: string
          actualizado_por: string
          creado_en: string
          actualizado_en: string
          numero: number
          estado: string
          observacion_revision: string | null
          enviado_en: string | null
          revisado_por: string | null
          revisado_en: string | null
          recibido_por: string | null
          recibido_en: string | null
          contenido_enviado: Json | null
        }
        Insert: {
          id?: string
          semana_inicio: string
          responsable: string
          resumen?: string
          incidencias?: string
          acciones?: string
          no_conformidades?: string
          indicadores?: string
          plan_siguiente?: string
          conclusiones?: string
          creado_por?: string
          actualizado_por?: string
          creado_en?: string
          actualizado_en?: string
          numero?: number
          estado?: string
          observacion_revision?: string | null
          enviado_en?: string | null
          revisado_por?: string | null
          revisado_en?: string | null
          recibido_por?: string | null
          recibido_en?: string | null
          contenido_enviado?: Json | null
        }
        Update: {
          id?: string
          semana_inicio?: string
          responsable?: string
          resumen?: string
          incidencias?: string
          acciones?: string
          no_conformidades?: string
          indicadores?: string
          plan_siguiente?: string
          conclusiones?: string
          creado_por?: string
          actualizado_por?: string
          creado_en?: string
          actualizado_en?: string
          numero?: number
          estado?: string
          observacion_revision?: string | null
          enviado_en?: string | null
          revisado_por?: string | null
          revisado_en?: string | null
          recibido_por?: string | null
          recibido_en?: string | null
          contenido_enviado?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "diseno_informes_actualizado_por_fkey"
            columns: ["actualizado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diseno_informes_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diseno_informes_recibido_por_fkey"
            columns: ["recibido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diseno_informes_revisado_por_fkey"
            columns: ["revisado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      diseno_tareas: {
        Row: {
          id: string
          orden_id: string
          integrante_id: string
          tipo: string
          componente: string
          fecha_inicio: string
          fecha_entrega: string
          observacion: string
          creado_por: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_id: string
          integrante_id: string
          tipo: string
          componente: string
          fecha_inicio: string
          fecha_entrega: string
          observacion?: string
          creado_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_id?: string
          integrante_id?: string
          tipo?: string
          componente?: string
          fecha_inicio?: string
          fecha_entrega?: string
          observacion?: string
          creado_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "diseno_tareas_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diseno_tareas_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_diseno_tarea_integrante_orden"
            columns: ["integrante_id", "orden_id"]
            isOneToOne: false
            referencedRelation: "ot_equipo_diseno"
            referencedColumns: ["id", "orden_id"]
          }
        ]
      }
      documentos_compra_material: {
        Row: {
          id: string
          orden_compra_id: string
          tipo: string
          nombre_archivo: string
          ruta_storage: string
          mime_type: string
          tamano_bytes: number
          subido_por: string
          creado_en: string
          actualizado_en: string
          numero_documento: string | null
          fecha_emision: string | null
          anulado_en: string | null
          anulado_por: string | null
          motivo_anulacion: string | null
          monto_de_la_parte: number | null
          parte_trae_igv: boolean | null
        }
        Insert: {
          id?: string
          orden_compra_id: string
          tipo: string
          nombre_archivo: string
          ruta_storage: string
          mime_type: string
          tamano_bytes: number
          subido_por?: string
          creado_en?: string
          actualizado_en?: string
          numero_documento?: string | null
          fecha_emision?: string | null
          anulado_en?: string | null
          anulado_por?: string | null
          motivo_anulacion?: string | null
          monto_de_la_parte?: number | null
          parte_trae_igv?: boolean | null
        }
        Update: {
          id?: string
          orden_compra_id?: string
          tipo?: string
          nombre_archivo?: string
          ruta_storage?: string
          mime_type?: string
          tamano_bytes?: number
          subido_por?: string
          creado_en?: string
          actualizado_en?: string
          numero_documento?: string | null
          fecha_emision?: string | null
          anulado_en?: string | null
          anulado_por?: string | null
          motivo_anulacion?: string | null
          monto_de_la_parte?: number | null
          parte_trae_igv?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "documentos_compra_material_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documentos_compra_material_orden_compra_id_fkey"
            columns: ["orden_compra_id"]
            isOneToOne: false
            referencedRelation: "ordenes_compra_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documentos_compra_material_subido_por_fkey"
            columns: ["subido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      documentos_orden_servicio: {
        Row: {
          id: string
          orden_servicio_id: string
          tipo: string
          numero: string | null
          nombre_archivo: string
          ruta_storage: string
          mime_type: string
          tamano_bytes: number
          subido_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
          fecha_emision: string | null
        }
        Insert: {
          id?: string
          orden_servicio_id: string
          tipo: string
          numero?: string | null
          nombre_archivo: string
          ruta_storage: string
          mime_type: string
          tamano_bytes: number
          subido_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          fecha_emision?: string | null
        }
        Update: {
          id?: string
          orden_servicio_id?: string
          tipo?: string
          numero?: string | null
          nombre_archivo?: string
          ruta_storage?: string
          mime_type?: string
          tamano_bytes?: number
          subido_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          fecha_emision?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "documentos_orden_servicio_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documentos_orden_servicio_orden_servicio_id_fkey"
            columns: ["orden_servicio_id"]
            isOneToOne: false
            referencedRelation: "ordenes_servicio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documentos_orden_servicio_subido_por_fkey"
            columns: ["subido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      documentos_servicio_no_aplican: {
        Row: {
          id: string
          orden_servicio_id: string
          documento: string
          no_aplica: boolean
          marcado_por: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_servicio_id: string
          documento: string
          no_aplica?: boolean
          marcado_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_servicio_id?: string
          documento?: string
          no_aplica?: boolean
          marcado_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "documentos_servicio_no_aplican_marcado_por_fkey"
            columns: ["marcado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documentos_servicio_no_aplican_orden_servicio_id_fkey"
            columns: ["orden_servicio_id"]
            isOneToOne: false
            referencedRelation: "ordenes_servicio"
            referencedColumns: ["id"]
          }
        ]
      }
      empresa: {
        Row: {
          id: string
          ruc: string
          razon_social: string
          nombre_comercial: string | null
          direccion: string | null
          distrito: string | null
          provincia: string | null
          departamento: string | null
          telefono: string | null
          correo: string | null
          web: string | null
          logo_url: string | null
          creado_en: string
          actualizado_en: string
          dias_laborables: number[]
        }
        Insert: {
          id?: string
          ruc: string
          razon_social: string
          nombre_comercial?: string | null
          direccion?: string | null
          distrito?: string | null
          provincia?: string | null
          departamento?: string | null
          telefono?: string | null
          correo?: string | null
          web?: string | null
          logo_url?: string | null
          creado_en?: string
          actualizado_en?: string
          dias_laborables?: number[]
        }
        Update: {
          id?: string
          ruc?: string
          razon_social?: string
          nombre_comercial?: string | null
          direccion?: string | null
          distrito?: string | null
          provincia?: string | null
          departamento?: string | null
          telefono?: string | null
          correo?: string | null
          web?: string | null
          logo_url?: string | null
          creado_en?: string
          actualizado_en?: string
          dias_laborables?: number[]
        }
        Relationships: []
      }
      equipo_bajas: {
        Row: {
          id: string
          equipo_id: string
          motivo: string
          dado_de_baja_en: string
          baja_por: string | null
          reactivado_en: string | null
          reactivado_por: string | null
          reactivacion_motivo: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          equipo_id: string
          motivo: string
          dado_de_baja_en: string
          baja_por?: string | null
          reactivado_en?: string | null
          reactivado_por?: string | null
          reactivacion_motivo?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          equipo_id?: string
          motivo?: string
          dado_de_baja_en?: string
          baja_por?: string | null
          reactivado_en?: string | null
          reactivado_por?: string | null
          reactivacion_motivo?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "equipo_bajas_baja_por_fkey"
            columns: ["baja_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipo_bajas_equipo_id_fkey"
            columns: ["equipo_id"]
            isOneToOne: false
            referencedRelation: "equipos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipo_bajas_reactivado_por_fkey"
            columns: ["reactivado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      equipo_categorias: {
        Row: {
          id: string
          nombre: string
          prefijo: string | null
          orden: number
          activo: boolean
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          nombre: string
          prefijo?: string | null
          orden?: number
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          nombre?: string
          prefijo?: string | null
          orden?: number
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: []
      }
      equipos: {
        Row: {
          id: string
          codigo: string
          descripcion: string
          categoria_id: string
          marca: string | null
          serie_maquina: string | null
          serie_cabezal: string | null
          area_id: string | null
          ubicacion: string | null
          a_cargo_de: string | null
          estado: string
          estado_nota: string | null
          estado_desde: string
          observaciones: string | null
          activo: boolean
          baja_motivo: string | null
          dado_de_baja_en: string | null
          baja_por: string | null
          creado_por: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          codigo: string
          descripcion: string
          categoria_id: string
          marca?: string | null
          serie_maquina?: string | null
          serie_cabezal?: string | null
          area_id?: string | null
          ubicacion?: string | null
          a_cargo_de?: string | null
          estado?: string
          estado_nota?: string | null
          estado_desde?: string
          observaciones?: string | null
          activo?: boolean
          baja_motivo?: string | null
          dado_de_baja_en?: string | null
          baja_por?: string | null
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          codigo?: string
          descripcion?: string
          categoria_id?: string
          marca?: string | null
          serie_maquina?: string | null
          serie_cabezal?: string | null
          area_id?: string | null
          ubicacion?: string | null
          a_cargo_de?: string | null
          estado?: string
          estado_nota?: string | null
          estado_desde?: string
          observaciones?: string | null
          activo?: boolean
          baja_motivo?: string | null
          dado_de_baja_en?: string | null
          baja_por?: string | null
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "equipos_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipos_baja_por_fkey"
            columns: ["baja_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipos_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "equipo_categorias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipos_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      etapa_responsables: {
        Row: {
          id: string
          etapa_id: string
          trabajador_id: string
          asignado_por: string
          asignado_en: string
          quitado_por: string | null
          quitado_en: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          etapa_id: string
          trabajador_id: string
          asignado_por?: string
          asignado_en?: string
          quitado_por?: string | null
          quitado_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          etapa_id?: string
          trabajador_id?: string
          asignado_por?: string
          asignado_en?: string
          quitado_por?: string | null
          quitado_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "etapa_responsables_asignado_por_fkey"
            columns: ["asignado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "etapa_responsables_etapa_id_fkey"
            columns: ["etapa_id"]
            isOneToOne: false
            referencedRelation: "codigo_etapas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "etapa_responsables_quitado_por_fkey"
            columns: ["quitado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "etapa_responsables_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          }
        ]
      }
      etapas_catalogo: {
        Row: {
          id: string
          codigo: string
          nombre: string
          descripcion: string | null
          orden_secuencia: number
          horas_estandar: number
          requiere_inspeccion: boolean
          permite_paralelo: boolean
          color: string | null
          activo: boolean
          creado_en: string
          actualizado_en: string
          dias_estandar: number
          area_id: string | null
        }
        Insert: {
          id?: string
          codigo: string
          nombre: string
          descripcion?: string | null
          orden_secuencia: number
          horas_estandar?: number
          requiere_inspeccion?: boolean
          permite_paralelo?: boolean
          color?: string | null
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
          dias_estandar?: number
          area_id?: string | null
        }
        Update: {
          id?: string
          codigo?: string
          nombre?: string
          descripcion?: string | null
          orden_secuencia?: number
          horas_estandar?: number
          requiere_inspeccion?: boolean
          permite_paralelo?: boolean
          color?: string | null
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
          dias_estandar?: number
          area_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "etapas_catalogo_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          }
        ]
      }
      facturas_venta: {
        Row: {
          id: string
          codigo_interno: string | null
          cotizacion_pdf_id: string
          cotizacion_numero: string
          cliente_id: string | null
          cliente: string
          numero: string
          fecha_emision: string
          fecha_vencimiento: string
          moneda: string
          total: number
          concepto: string | null
          ruta_storage: string
          nombre_archivo: string
          tamano_bytes: number
          registrado_por: string
          anulada_por: string | null
          anulada_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          codigo_interno?: string | null
          cotizacion_pdf_id: string
          cotizacion_numero: string
          cliente_id?: string | null
          cliente: string
          numero: string
          fecha_emision: string
          fecha_vencimiento: string
          moneda: string
          total: number
          concepto?: string | null
          ruta_storage: string
          nombre_archivo: string
          tamano_bytes: number
          registrado_por?: string
          anulada_por?: string | null
          anulada_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          codigo_interno?: string | null
          cotizacion_pdf_id?: string
          cotizacion_numero?: string
          cliente_id?: string | null
          cliente?: string
          numero?: string
          fecha_emision?: string
          fecha_vencimiento?: string
          moneda?: string
          total?: number
          concepto?: string | null
          ruta_storage?: string
          nombre_archivo?: string
          tamano_bytes?: number
          registrado_por?: string
          anulada_por?: string | null
          anulada_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "facturas_venta_anulada_por_fkey"
            columns: ["anulada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "facturas_venta_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "facturas_venta_cotizacion_pdf_id_fkey"
            columns: ["cotizacion_pdf_id"]
            isOneToOne: false
            referencedRelation: "cotizaciones_pdf"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "facturas_venta_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      facturas_venta_unidades: {
        Row: {
          id: string
          factura_id: string
          numero_de_unidad: number
          de_unidades: number
          codigo_interno: string | null
          monto: number
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          factura_id: string
          numero_de_unidad: number
          de_unidades: number
          codigo_interno?: string | null
          monto: number
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          factura_id?: string
          numero_de_unidad?: number
          de_unidades?: number
          codigo_interno?: string | null
          monto?: number
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "facturas_venta_unidades_factura_id_fkey"
            columns: ["factura_id"]
            isOneToOne: false
            referencedRelation: "facturas_venta"
            referencedColumns: ["id"]
          }
        ]
      }
      feriados: {
        Row: {
          fecha: string
          nombre: string
          ambito: string
          laborable: boolean
          observacion: string | null
          creado_en: string
        }
        Insert: {
          fecha: string
          nombre: string
          ambito?: string
          laborable?: boolean
          observacion?: string | null
          creado_en?: string
        }
        Update: {
          fecha?: string
          nombre?: string
          ambito?: string
          laborable?: boolean
          observacion?: string | null
          creado_en?: string
        }
        Relationships: []
      }
      flota_avance_fotos: {
        Row: {
          id: string
          avance_id: string
          flota_id: string
          bucket: string
          ruta_storage: string
          nombre_archivo: string
          mime_type: string | null
          tamano_bytes: number | null
          pie: string | null
          orden_visual: number
          creado_en: string
        }
        Insert: {
          id?: string
          avance_id: string
          flota_id: string
          bucket?: string
          ruta_storage: string
          nombre_archivo: string
          mime_type?: string | null
          tamano_bytes?: number | null
          pie?: string | null
          orden_visual?: number
          creado_en?: string
        }
        Update: {
          id?: string
          avance_id?: string
          flota_id?: string
          bucket?: string
          ruta_storage?: string
          nombre_archivo?: string
          mime_type?: string | null
          tamano_bytes?: number | null
          pie?: string | null
          orden_visual?: number
          creado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_flota_foto_de_su_reporte"
            columns: ["avance_id", "flota_id"]
            isOneToOne: false
            referencedRelation: "flota_avances"
            referencedColumns: ["id", "flota_id"]
          }
        ]
      }
      flota_avances: {
        Row: {
          id: string
          flota_id: string
          area_id: string
          fecha: string
          descripcion: string
          avance_porcentaje: number | null
          impedimento: string | null
          registrado_por: string | null
          creado_en: string
          actualizado_en: string
          revision: Database["public"]["Enums"]["estado_revision"]
          revisado_por: string | null
          revisado_en: string | null
          observacion: string | null
          corregido_en: string | null
        }
        Insert: {
          id?: string
          flota_id: string
          area_id: string
          fecha?: string
          descripcion: string
          avance_porcentaje?: number | null
          impedimento?: string | null
          registrado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          revision?: Database["public"]["Enums"]["estado_revision"]
          revisado_por?: string | null
          revisado_en?: string | null
          observacion?: string | null
          corregido_en?: string | null
        }
        Update: {
          id?: string
          flota_id?: string
          area_id?: string
          fecha?: string
          descripcion?: string
          avance_porcentaje?: number | null
          impedimento?: string | null
          registrado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          revision?: Database["public"]["Enums"]["estado_revision"]
          revisado_por?: string | null
          revisado_en?: string | null
          observacion?: string | null
          corregido_en?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "flota_avances_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flota_avances_flota_id_fkey"
            columns: ["flota_id"]
            isOneToOne: false
            referencedRelation: "flota_unidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flota_avances_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flota_avances_revisado_por_fkey"
            columns: ["revisado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      flota_unidades: {
        Row: {
          id: string
          placa: string | null
          placa_clave: string | null
          descripcion: string | null
          cliente: string | null
          trajo: string | null
          trabajo: string
          estado: Database["public"]["Enums"]["estado_flota"]
          ingreso: string
          lista_en: string | null
          salio_en: string | null
          salio_por: string | null
          retiro: string | null
          sede_id: string | null
          registrado_por: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          placa?: string | null
          descripcion?: string | null
          cliente?: string | null
          trajo?: string | null
          trabajo: string
          estado?: Database["public"]["Enums"]["estado_flota"]
          ingreso?: string
          lista_en?: string | null
          salio_en?: string | null
          salio_por?: string | null
          retiro?: string | null
          sede_id?: string | null
          registrado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          placa?: string | null
          descripcion?: string | null
          cliente?: string | null
          trajo?: string | null
          trabajo?: string
          estado?: Database["public"]["Enums"]["estado_flota"]
          ingreso?: string
          lista_en?: string | null
          salio_en?: string | null
          salio_por?: string | null
          retiro?: string | null
          sede_id?: string | null
          registrado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "flota_unidades_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flota_unidades_salio_por_fkey"
            columns: ["salio_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flota_unidades_sede_id_fkey"
            columns: ["sede_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          }
        ]
      }
      garantia_reclamo_fotos: {
        Row: {
          id: string
          reclamo_id: string
          orden: number
          ruta: string
          mime_type: string
          tamano_bytes: number
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          reclamo_id: string
          orden: number
          ruta: string
          mime_type: string
          tamano_bytes: number
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          reclamo_id?: string
          orden?: number
          ruta?: string
          mime_type?: string
          tamano_bytes?: number
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "garantia_reclamo_fotos_reclamo_id_fkey"
            columns: ["reclamo_id"]
            isOneToOne: false
            referencedRelation: "garantia_reclamos"
            referencedColumns: ["id"]
          }
        ]
      }
      garantia_reclamos: {
        Row: {
          id: string
          numero: string
          unidad_id: string | null
          cliente_id: string
          descripcion: string
          trae: string | null
          contacto: string | null
          estado: string
          orden_id: string | null
          ot_enlazada_por: string | null
          ot_enlazada_en: string | null
          no_procede_motivo: string | null
          causa: string | null
          causa_detalle: string | null
          cerrado_por: string | null
          cerrado_en: string | null
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
          unidad_por_confirmar: string | null
          unidad_confirmada_en: string | null
          unidad_confirmada_por: string | null
          causa_anotada_en: string | null
          causa_anotada_por: string | null
        }
        Insert: {
          id?: string
          numero: string
          unidad_id?: string | null
          cliente_id: string
          descripcion: string
          trae?: string | null
          contacto?: string | null
          estado?: string
          orden_id?: string | null
          ot_enlazada_por?: string | null
          ot_enlazada_en?: string | null
          no_procede_motivo?: string | null
          causa?: string | null
          causa_detalle?: string | null
          cerrado_por?: string | null
          cerrado_en?: string | null
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          unidad_por_confirmar?: string | null
          unidad_confirmada_en?: string | null
          unidad_confirmada_por?: string | null
          causa_anotada_en?: string | null
          causa_anotada_por?: string | null
        }
        Update: {
          id?: string
          numero?: string
          unidad_id?: string | null
          cliente_id?: string
          descripcion?: string
          trae?: string | null
          contacto?: string | null
          estado?: string
          orden_id?: string | null
          ot_enlazada_por?: string | null
          ot_enlazada_en?: string | null
          no_procede_motivo?: string | null
          causa?: string | null
          causa_detalle?: string | null
          cerrado_por?: string | null
          cerrado_en?: string | null
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          unidad_por_confirmar?: string | null
          unidad_confirmada_en?: string | null
          unidad_confirmada_por?: string | null
          causa_anotada_en?: string | null
          causa_anotada_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "garantia_reclamos_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "garantia_reclamos_causa_anotada_por_fkey"
            columns: ["causa_anotada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "garantia_reclamos_cerrado_por_fkey"
            columns: ["cerrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "garantia_reclamos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "garantia_reclamos_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "garantia_reclamos_ot_enlazada_por_fkey"
            columns: ["ot_enlazada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "garantia_reclamos_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "garantia_reclamos_unidad_confirmada_por_fkey"
            columns: ["unidad_confirmada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "garantia_reclamos_unidad_id_fkey"
            columns: ["unidad_id"]
            isOneToOne: false
            referencedRelation: "unidades"
            referencedColumns: ["id"]
          }
        ]
      }
      gastos_generales_mes: {
        Row: {
          id: string
          periodo: string
          concepto: string
          descripcion: string
          monto: number
          moneda: string
          reparto: string
          tasa: number | null
          estado: string
          motivo_anulacion: string | null
          anulado_por: string | null
          anulado_en: string | null
          registrado_por: string
          creado_en: string
          actualizado_en: string
          fecha_pago: string | null
          comprobante_ruta: string | null
          comprobante_nombre: string | null
          comprobante_mime: string | null
          comprobante_tamano: number | null
        }
        Insert: {
          id: string
          periodo: string
          concepto: string
          descripcion: string
          monto: number
          moneda: string
          reparto: string
          tasa?: number | null
          estado?: string
          motivo_anulacion?: string | null
          anulado_por?: string | null
          anulado_en?: string | null
          registrado_por?: string
          creado_en?: string
          actualizado_en?: string
          fecha_pago?: string | null
          comprobante_ruta?: string | null
          comprobante_nombre?: string | null
          comprobante_mime?: string | null
          comprobante_tamano?: number | null
        }
        Update: {
          id?: string
          periodo?: string
          concepto?: string
          descripcion?: string
          monto?: number
          moneda?: string
          reparto?: string
          tasa?: number | null
          estado?: string
          motivo_anulacion?: string | null
          anulado_por?: string | null
          anulado_en?: string | null
          registrado_por?: string
          creado_en?: string
          actualizado_en?: string
          fecha_pago?: string | null
          comprobante_ruta?: string | null
          comprobante_nombre?: string | null
          comprobante_mime?: string | null
          comprobante_tamano?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "gastos_generales_mes_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gastos_generales_mes_concepto_fkey"
            columns: ["concepto"]
            isOneToOne: false
            referencedRelation: "conceptos_gasto_general"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "gastos_generales_mes_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      guias_remision_compra: {
        Row: {
          id: string
          orden_compra_id: string
          numero: string
          fecha_emision: string
          nombre_archivo: string
          ruta: string
          tamano_bytes: number
          cargada_por: string
          cargada_en: string
          anulada_en: string | null
          anulada_por: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_compra_id: string
          numero: string
          fecha_emision: string
          nombre_archivo: string
          ruta: string
          tamano_bytes: number
          cargada_por?: string
          cargada_en?: string
          anulada_en?: string | null
          anulada_por?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_compra_id?: string
          numero?: string
          fecha_emision?: string
          nombre_archivo?: string
          ruta?: string
          tamano_bytes?: number
          cargada_por?: string
          cargada_en?: string
          anulada_en?: string | null
          anulada_por?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "guias_remision_compra_anulada_por_fkey"
            columns: ["anulada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guias_remision_compra_cargada_por_fkey"
            columns: ["cargada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guias_remision_compra_orden_compra_id_fkey"
            columns: ["orden_compra_id"]
            isOneToOne: false
            referencedRelation: "ordenes_compra_materiales"
            referencedColumns: ["id"]
          }
        ]
      }
      horas_compensadas: {
        Row: {
          id: string
          trabajador_id: string
          fecha: string
          horas: number
          motivo: string
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
          permiso_id: string | null
        }
        Insert: {
          id?: string
          trabajador_id: string
          fecha: string
          horas: number
          motivo: string
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          permiso_id?: string | null
        }
        Update: {
          id?: string
          trabajador_id?: string
          fecha?: string
          horas?: number
          motivo?: string
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          permiso_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "horas_compensadas_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "horas_compensadas_permiso_id_fkey"
            columns: ["permiso_id"]
            isOneToOne: false
            referencedRelation: "permisos_personal"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "horas_compensadas_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "horas_compensadas_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          }
        ]
      }
      horas_extras_decisiones: {
        Row: {
          id: string
          trabajador_id: string
          fecha: string
          horas: number
          horas_tramo1: number
          horas_tramo2: number
          decision: string
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
          rxh_personal_id: string | null
        }
        Insert: {
          id?: string
          trabajador_id: string
          fecha: string
          horas: number
          horas_tramo1: number
          horas_tramo2: number
          decision: string
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          rxh_personal_id?: string | null
        }
        Update: {
          id?: string
          trabajador_id?: string
          fecha?: string
          horas?: number
          horas_tramo1?: number
          horas_tramo2?: number
          decision?: string
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          rxh_personal_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "horas_extras_decisiones_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "horas_extras_decisiones_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "horas_extras_decisiones_rxh_personal_id_fkey"
            columns: ["rxh_personal_id"]
            isOneToOne: false
            referencedRelation: "rxh_personal"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "horas_extras_decisiones_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          }
        ]
      }
      huellas_de_envio: {
        Row: {
          registro: string
          momento: string
          huella: string
          anotado_en: string
        }
        Insert: {
          registro: string
          momento: string
          huella: string
          anotado_en?: string
        }
        Update: {
          registro?: string
          momento?: string
          huella?: string
          anotado_en?: string
        }
        Relationships: []
      }
      informe_mensual_archivos: {
        Row: {
          id: string
          informe_id: string
          descripcion: string
          archivo_ruta: string
          archivo_nombre: string | null
          archivo_mime: string
          archivo_tamano: number
          subido_por: string
          retirado_por: string | null
          retirado_en: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          informe_id: string
          descripcion: string
          archivo_ruta: string
          archivo_nombre?: string | null
          archivo_mime: string
          archivo_tamano: number
          subido_por?: string
          retirado_por?: string | null
          retirado_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          informe_id?: string
          descripcion?: string
          archivo_ruta?: string
          archivo_nombre?: string | null
          archivo_mime?: string
          archivo_tamano?: number
          subido_por?: string
          retirado_por?: string | null
          retirado_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "informe_mensual_archivos_informe_id_fkey"
            columns: ["informe_id"]
            isOneToOne: false
            referencedRelation: "informes_mensuales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "informe_mensual_archivos_retirado_por_fkey"
            columns: ["retirado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "informe_mensual_archivos_subido_por_fkey"
            columns: ["subido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      informe_mensual_renglones: {
        Row: {
          id: string
          informe_id: string
          objetivo_id: string
          resultado: number | null
          cumplimiento: string | null
          comentario: string | null
          en_el_informe: boolean
          tipo: string | null
          descripcion: string | null
          indicador: string | null
          meta: number | null
          unidad: string | null
          sentido: string | null
          peso: number | null
          orden: number | null
          logro_pct: number | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          informe_id: string
          objetivo_id: string
          resultado?: number | null
          cumplimiento?: string | null
          comentario?: string | null
          en_el_informe?: boolean
          tipo?: string | null
          descripcion?: string | null
          indicador?: string | null
          meta?: number | null
          unidad?: string | null
          sentido?: string | null
          peso?: number | null
          orden?: number | null
          logro_pct?: number | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          informe_id?: string
          objetivo_id?: string
          resultado?: number | null
          cumplimiento?: string | null
          comentario?: string | null
          en_el_informe?: boolean
          tipo?: string | null
          descripcion?: string | null
          indicador?: string | null
          meta?: number | null
          unidad?: string | null
          sentido?: string | null
          peso?: number | null
          orden?: number | null
          logro_pct?: number | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "informe_mensual_renglones_informe_id_fkey"
            columns: ["informe_id"]
            isOneToOne: false
            referencedRelation: "informes_mensuales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "informe_mensual_renglones_objetivo_id_fkey"
            columns: ["objetivo_id"]
            isOneToOne: false
            referencedRelation: "area_objetivos"
            referencedColumns: ["id"]
          }
        ]
      }
      informes_mensuales: {
        Row: {
          id: string
          area_id: string
          mes: string
          version: number
          codigo: string
          estado: string
          vence_el: string
          dificultades: string | null
          plan_siguiente: string | null
          logro_pct: number | null
          dias_de_atraso: number | null
          enviado_por: string | null
          enviado_en: string | null
          abierto_por: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          area_id: string
          mes: string
          version?: number
          codigo: string
          estado?: string
          vence_el: string
          dificultades?: string | null
          plan_siguiente?: string | null
          logro_pct?: number | null
          dias_de_atraso?: number | null
          enviado_por?: string | null
          enviado_en?: string | null
          abierto_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          area_id?: string
          mes?: string
          version?: number
          codigo?: string
          estado?: string
          vence_el?: string
          dificultades?: string | null
          plan_siguiente?: string | null
          logro_pct?: number | null
          dias_de_atraso?: number | null
          enviado_por?: string | null
          enviado_en?: string | null
          abierto_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "informes_mensuales_abierto_por_fkey"
            columns: ["abierto_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "informes_mensuales_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "informes_mensuales_enviado_por_fkey"
            columns: ["enviado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ingresos_pendientes_almacen: {
        Row: {
          id: string
          orden_compra_id: string
          orden_compra_detalle_id: string
          material_id: string
          requerimiento_detalle_id: string | null
          orden_id: string | null
          cantidad: number
          precio_unitario: number | null
          moneda: string | null
          dejado_por: string
          dejado_en: string
          estado: string
          cantidad_validada: number | null
          movimiento_id: string | null
          validado_por: string | null
          validado_en: string | null
          observacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_compra_id: string
          orden_compra_detalle_id: string
          material_id: string
          requerimiento_detalle_id?: string | null
          orden_id?: string | null
          cantidad: number
          precio_unitario?: number | null
          moneda?: string | null
          dejado_por: string
          dejado_en: string
          estado?: string
          cantidad_validada?: number | null
          movimiento_id?: string | null
          validado_por?: string | null
          validado_en?: string | null
          observacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_compra_id?: string
          orden_compra_detalle_id?: string
          material_id?: string
          requerimiento_detalle_id?: string | null
          orden_id?: string | null
          cantidad?: number
          precio_unitario?: number | null
          moneda?: string | null
          dejado_por?: string
          dejado_en?: string
          estado?: string
          cantidad_validada?: number | null
          movimiento_id?: string | null
          validado_por?: string | null
          validado_en?: string | null
          observacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ingresos_pendientes_almacen_dejado_por_fkey"
            columns: ["dejado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ingresos_pendientes_almacen_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ingresos_pendientes_almacen_movimiento_id_fkey"
            columns: ["movimiento_id"]
            isOneToOne: true
            referencedRelation: "movimientos_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ingresos_pendientes_almacen_orden_compra_detalle_id_fkey"
            columns: ["orden_compra_detalle_id"]
            isOneToOne: true
            referencedRelation: "orden_compra_material_detalles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ingresos_pendientes_almacen_orden_compra_id_fkey"
            columns: ["orden_compra_id"]
            isOneToOne: false
            referencedRelation: "ordenes_compra_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ingresos_pendientes_almacen_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ingresos_pendientes_almacen_requerimiento_detalle_id_fkey"
            columns: ["requerimiento_detalle_id"]
            isOneToOne: false
            referencedRelation: "requerimiento_material_detalles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ingresos_pendientes_almacen_validado_por_fkey"
            columns: ["validado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      liberaciones_tesoreria: {
        Row: {
          id: string
          orden_id: string
          liberado_por: string
          liberado_en: string
          observacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_id: string
          liberado_por?: string
          liberado_en?: string
          observacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_id?: string
          liberado_por?: string
          liberado_en?: string
          observacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "liberaciones_tesoreria_liberado_por_fkey"
            columns: ["liberado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "liberaciones_tesoreria_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: true
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          }
        ]
      }
      material_fotos: {
        Row: {
          id: string
          material_id: string
          ruta: string
          mime_type: string
          tamano_bytes: number
          subida_por: string | null
          subida_en: string
          quitada_por: string | null
          quitada_en: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          material_id: string
          ruta: string
          mime_type: string
          tamano_bytes: number
          subida_por?: string | null
          subida_en?: string
          quitada_por?: string | null
          quitada_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          material_id?: string
          ruta?: string
          mime_type?: string
          tamano_bytes?: number
          subida_por?: string | null
          subida_en?: string
          quitada_por?: string | null
          quitada_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "material_fotos_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_fotos_quitada_por_fkey"
            columns: ["quitada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_fotos_subida_por_fkey"
            columns: ["subida_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      materiales: {
        Row: {
          id: string
          codigo: string
          descripcion: string
          categoria_id: string
          unidad_medida_id: string
          especificacion_tecnica: string | null
          espesor_mm: number | null
          ancho_mm: number | null
          largo_mm: number | null
          calidad_acero: string | null
          marca: string | null
          modelo: string | null
          peso_unitario_kg: number | null
          imagen_url: string | null
          observaciones: string | null
          activo: boolean
          creado_por: string | null
          creado_en: string
          actualizado_en: string
          creado_desde_ot: string | null
          codigo_almacen_origen: string | null
          unidad_pendiente: boolean
          stock_minimo: number | null
          compra_por_mayor: number | null
          revision_almacen_pendiente: boolean
          revisado_por: string | null
          revisado_en: string | null
          subfamilia_id: string | null
          de_oficina: boolean
          unidad_desde: string | null
        }
        Insert: {
          id?: string
          codigo: string
          descripcion: string
          categoria_id: string
          unidad_medida_id: string
          especificacion_tecnica?: string | null
          espesor_mm?: number | null
          ancho_mm?: number | null
          largo_mm?: number | null
          calidad_acero?: string | null
          marca?: string | null
          modelo?: string | null
          peso_unitario_kg?: number | null
          imagen_url?: string | null
          observaciones?: string | null
          activo?: boolean
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          creado_desde_ot?: string | null
          codigo_almacen_origen?: string | null
          unidad_pendiente?: boolean
          stock_minimo?: number | null
          compra_por_mayor?: number | null
          revision_almacen_pendiente?: boolean
          revisado_por?: string | null
          revisado_en?: string | null
          subfamilia_id?: string | null
          de_oficina?: boolean
          unidad_desde?: string | null
        }
        Update: {
          id?: string
          codigo?: string
          descripcion?: string
          categoria_id?: string
          unidad_medida_id?: string
          especificacion_tecnica?: string | null
          espesor_mm?: number | null
          ancho_mm?: number | null
          largo_mm?: number | null
          calidad_acero?: string | null
          marca?: string | null
          modelo?: string | null
          peso_unitario_kg?: number | null
          imagen_url?: string | null
          observaciones?: string | null
          activo?: boolean
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          creado_desde_ot?: string | null
          codigo_almacen_origen?: string | null
          unidad_pendiente?: boolean
          stock_minimo?: number | null
          compra_por_mayor?: number | null
          revision_almacen_pendiente?: boolean
          revisado_por?: string | null
          revisado_en?: string | null
          subfamilia_id?: string | null
          de_oficina?: boolean
          unidad_desde?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "materiales_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "categorias_material"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materiales_creado_desde_ot_fkey"
            columns: ["creado_desde_ot"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materiales_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materiales_revisado_por_fkey"
            columns: ["revisado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materiales_subfamilia_id_fkey"
            columns: ["subfamilia_id"]
            isOneToOne: false
            referencedRelation: "subfamilias_material"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materiales_unidad_medida_id_fkey"
            columns: ["unidad_medida_id"]
            isOneToOne: false
            referencedRelation: "unidades_medida"
            referencedColumns: ["id"]
          }
        ]
      }
      materiales_repetidos: {
        Row: {
          id: string
          repetido_id: string
          queda_id: string
          estado: string
          nota: string | null
          saldo_repetido: number | null
          saldo_queda: number | null
          saldo_final: number | null
          antes: Json | null
          resuelto_por: string | null
          resuelto_en: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          repetido_id: string
          queda_id: string
          estado?: string
          nota?: string | null
          saldo_repetido?: number | null
          saldo_queda?: number | null
          saldo_final?: number | null
          antes?: Json | null
          resuelto_por?: string | null
          resuelto_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          repetido_id?: string
          queda_id?: string
          estado?: string
          nota?: string | null
          saldo_repetido?: number | null
          saldo_queda?: number | null
          saldo_final?: number | null
          antes?: Json | null
          resuelto_por?: string | null
          resuelto_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "materiales_repetidos_queda_id_fkey"
            columns: ["queda_id"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materiales_repetidos_repetido_id_fkey"
            columns: ["repetido_id"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materiales_repetidos_resuelto_por_fkey"
            columns: ["resuelto_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      movimientos_caja: {
        Row: {
          id: string
          caja_id: string
          fecha: string
          tipo: string
          monto: number
          descripcion: string
          codigo_interno: string | null
          operacion: string | null
          tipo_cambio: number | null
          origen: string
          origen_id: string | null
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          caja_id: string
          fecha: string
          tipo: string
          monto: number
          descripcion: string
          codigo_interno?: string | null
          operacion?: string | null
          tipo_cambio?: number | null
          origen?: string
          origen_id?: string | null
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          caja_id?: string
          fecha?: string
          tipo?: string
          monto?: number
          descripcion?: string
          codigo_interno?: string | null
          operacion?: string | null
          tipo_cambio?: number | null
          origen?: string
          origen_id?: string | null
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "movimientos_caja_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_caja_caja_id_fkey"
            columns: ["caja_id"]
            isOneToOne: false
            referencedRelation: "cajas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_caja_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      movimientos_materiales: {
        Row: {
          id: string
          tipo: string
          requerimiento_detalle_id: string | null
          orden_compra_detalle_id: string | null
          cantidad: number
          documento_referencia: string | null
          responsable_id: string | null
          registrado_por: string
          registrado_en: string
          material_id: string | null
          origen: string
          foto_ruta: string | null
          recibido_por_nombre: string | null
          cantidad_de_stock: number
          precio_unitario: number | null
          moneda: string | null
          devolucion_de: string | null
          unidad_id: string | null
          codigo_unidad: string | null
          orden_id: string | null
          desde_planilla: boolean
          cargado_en: string
          codigo_interno: string | null
          requerimiento_linea_id: string | null
          formato_ruta: string | null
          formato_cerrado_en: string | null
          formato_cerrado_por: string | null
          numero_salida: string | null
          de_la_unidad: number | null
          devuelve_ingreso: string | null
          se_repone: boolean | null
          motivo_devolucion: string | null
          repone_devolucion: string | null
          reposicion_cancelada_en: string | null
          reposicion_cancelada_por: string | null
          reposicion_cancelada_motivo: string | null
        }
        Insert: {
          id: string
          tipo: string
          requerimiento_detalle_id?: string | null
          orden_compra_detalle_id?: string | null
          cantidad: number
          documento_referencia?: string | null
          responsable_id?: string | null
          registrado_por?: string
          registrado_en?: string
          material_id?: string | null
          origen?: string
          foto_ruta?: string | null
          recibido_por_nombre?: string | null
          cantidad_de_stock?: number
          precio_unitario?: number | null
          moneda?: string | null
          devolucion_de?: string | null
          unidad_id?: string | null
          codigo_unidad?: string | null
          orden_id?: string | null
          desde_planilla?: boolean
          cargado_en?: string
          codigo_interno?: string | null
          requerimiento_linea_id?: string | null
          formato_ruta?: string | null
          formato_cerrado_en?: string | null
          formato_cerrado_por?: string | null
          numero_salida?: string | null
          de_la_unidad?: number | null
          devuelve_ingreso?: string | null
          se_repone?: boolean | null
          motivo_devolucion?: string | null
          repone_devolucion?: string | null
          reposicion_cancelada_en?: string | null
          reposicion_cancelada_por?: string | null
          reposicion_cancelada_motivo?: string | null
        }
        Update: {
          id?: string
          tipo?: string
          requerimiento_detalle_id?: string | null
          orden_compra_detalle_id?: string | null
          cantidad?: number
          documento_referencia?: string | null
          responsable_id?: string | null
          registrado_por?: string
          registrado_en?: string
          material_id?: string | null
          origen?: string
          foto_ruta?: string | null
          recibido_por_nombre?: string | null
          cantidad_de_stock?: number
          precio_unitario?: number | null
          moneda?: string | null
          devolucion_de?: string | null
          unidad_id?: string | null
          codigo_unidad?: string | null
          orden_id?: string | null
          desde_planilla?: boolean
          cargado_en?: string
          codigo_interno?: string | null
          requerimiento_linea_id?: string | null
          formato_ruta?: string | null
          formato_cerrado_en?: string | null
          formato_cerrado_por?: string | null
          numero_salida?: string | null
          de_la_unidad?: number | null
          devuelve_ingreso?: string | null
          se_repone?: boolean | null
          motivo_devolucion?: string | null
          repone_devolucion?: string | null
          reposicion_cancelada_en?: string | null
          reposicion_cancelada_por?: string | null
          reposicion_cancelada_motivo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_mov_material_oc"
            columns: ["orden_compra_detalle_id", "requerimiento_detalle_id"]
            isOneToOne: false
            referencedRelation: "orden_compra_material_detalles"
            referencedColumns: ["id", "requerimiento_detalle_id"]
          },
          {
            foreignKeyName: "fk_mov_material_oc_linea"
            columns: ["orden_compra_detalle_id"]
            isOneToOne: false
            referencedRelation: "orden_compra_material_detalles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_materiales_devolucion_de_fkey"
            columns: ["devolucion_de"]
            isOneToOne: false
            referencedRelation: "movimientos_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_materiales_devuelve_ingreso_fkey"
            columns: ["devuelve_ingreso"]
            isOneToOne: false
            referencedRelation: "movimientos_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_materiales_formato_cerrado_por_fkey"
            columns: ["formato_cerrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_materiales_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_materiales_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_materiales_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_materiales_repone_devolucion_fkey"
            columns: ["repone_devolucion"]
            isOneToOne: false
            referencedRelation: "movimientos_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_materiales_reposicion_cancelada_por_fkey"
            columns: ["reposicion_cancelada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_materiales_requerimiento_detalle_id_fkey"
            columns: ["requerimiento_detalle_id"]
            isOneToOne: false
            referencedRelation: "requerimiento_material_detalles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_materiales_requerimiento_linea_id_fkey"
            columns: ["requerimiento_linea_id"]
            isOneToOne: false
            referencedRelation: "requerimiento_lineas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_materiales_responsable_id_fkey"
            columns: ["responsable_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_materiales_unidad_id_fkey"
            columns: ["unidad_id"]
            isOneToOne: false
            referencedRelation: "unidades"
            referencedColumns: ["id"]
          }
        ]
      }
      notas_credito_compra: {
        Row: {
          id: string
          adquisicion_id: string
          numero: string
          proveedor: string
          ruc_proveedor: string | null
          fecha_emision: string
          moneda: string
          monto: number
          tipo: string
          devolucion_id: string | null
          motivo: string
          archivo_ruta: string
          archivo_mime: string
          archivo_tamano: number
          registrado_por: string
          creado_en: string
          actualizado_en: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          por_lo_que_no_llego: boolean
        }
        Insert: {
          id?: string
          adquisicion_id: string
          numero: string
          proveedor: string
          ruc_proveedor?: string | null
          fecha_emision: string
          moneda: string
          monto: number
          tipo: string
          devolucion_id?: string | null
          motivo: string
          archivo_ruta: string
          archivo_mime: string
          archivo_tamano: number
          registrado_por?: string
          creado_en?: string
          actualizado_en?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          por_lo_que_no_llego?: boolean
        }
        Update: {
          id?: string
          adquisicion_id?: string
          numero?: string
          proveedor?: string
          ruc_proveedor?: string | null
          fecha_emision?: string
          moneda?: string
          monto?: number
          tipo?: string
          devolucion_id?: string | null
          motivo?: string
          archivo_ruta?: string
          archivo_mime?: string
          archivo_tamano?: number
          registrado_por?: string
          creado_en?: string
          actualizado_en?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          por_lo_que_no_llego?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "notas_credito_compra_adquisicion_id_fkey"
            columns: ["adquisicion_id"]
            isOneToOne: false
            referencedRelation: "adquisiciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notas_credito_compra_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notas_credito_compra_devolucion_id_fkey"
            columns: ["devolucion_id"]
            isOneToOne: false
            referencedRelation: "movimientos_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notas_credito_compra_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      notificaciones: {
        Row: {
          id: string
          usuario_id: string
          titulo: string
          cuerpo: string | null
          ruta: string | null
          origen_tabla: string | null
          origen_id: string | null
          leida_en: string | null
          creado_en: string
        }
        Insert: {
          id?: string
          usuario_id: string
          titulo: string
          cuerpo?: string | null
          ruta?: string | null
          origen_tabla?: string | null
          origen_id?: string | null
          leida_en?: string | null
          creado_en?: string
        }
        Update: {
          id?: string
          usuario_id?: string
          titulo?: string
          cuerpo?: string | null
          ruta?: string | null
          origen_tabla?: string | null
          origen_id?: string | null
          leida_en?: string | null
          creado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "notificaciones_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      notificaciones_archivo_20260929: {
        Row: {
          id: string
          usuario_id: string
          titulo: string
          cuerpo: string | null
          ruta: string | null
          origen_tabla: string | null
          origen_id: string | null
          leida_en: string | null
          creado_en: string
          archivado_en: string
        }
        Insert: {
          id: string
          usuario_id: string
          titulo: string
          cuerpo?: string | null
          ruta?: string | null
          origen_tabla?: string | null
          origen_id?: string | null
          leida_en?: string | null
          creado_en: string
          archivado_en?: string
        }
        Update: {
          id?: string
          usuario_id?: string
          titulo?: string
          cuerpo?: string | null
          ruta?: string | null
          origen_tabla?: string | null
          origen_id?: string | null
          leida_en?: string | null
          creado_en?: string
          archivado_en?: string
        }
        Relationships: []
      }
      observaciones_personal: {
        Row: {
          id: string
          trabajador_id: string
          fecha: string
          tipo: string
          motivo: string
          detalle: string
          codigo_interno: string | null
          dias_suspension: number | null
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
          permiso_id: string | null
        }
        Insert: {
          id?: string
          trabajador_id: string
          fecha: string
          tipo: string
          motivo: string
          detalle: string
          codigo_interno?: string | null
          dias_suspension?: number | null
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          permiso_id?: string | null
        }
        Update: {
          id?: string
          trabajador_id?: string
          fecha?: string
          tipo?: string
          motivo?: string
          detalle?: string
          codigo_interno?: string | null
          dias_suspension?: number | null
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          permiso_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "observaciones_personal_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "observaciones_personal_permiso_id_fkey"
            columns: ["permiso_id"]
            isOneToOne: false
            referencedRelation: "permisos_personal"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "observaciones_personal_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "observaciones_personal_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          }
        ]
      }
      oficina_pagos: {
        Row: {
          id: string
          trabajador_id: string
          desde: string
          hasta: string
          monto: number
          aportes: number
          nota: string | null
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
          como_se_paga: string | null
        }
        Insert: {
          id?: string
          trabajador_id: string
          desde: string
          hasta: string
          monto: number
          aportes?: number
          nota?: string | null
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          como_se_paga?: string | null
        }
        Update: {
          id?: string
          trabajador_id?: string
          desde?: string
          hasta?: string
          monto?: number
          aportes?: number
          nota?: string | null
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          como_se_paga?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "oficina_pagos_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "oficina_pagos_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "oficina_pagos_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          }
        ]
      }
      oficina_pagos_tesoreria: {
        Row: {
          id: string
          pago_id: string
          fecha_pago: string
          monto: number
          operacion: string | null
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          pago_id: string
          fecha_pago: string
          monto: number
          operacion?: string | null
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          pago_id?: string
          fecha_pago?: string
          monto?: number
          operacion?: string | null
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "oficina_pagos_tesoreria_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "oficina_pagos_tesoreria_pago_id_fkey"
            columns: ["pago_id"]
            isOneToOne: false
            referencedRelation: "oficina_pagos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "oficina_pagos_tesoreria_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      orden_compra_material_detalles: {
        Row: {
          id: string
          orden_compra_id: string
          requerimiento_id: string | null
          requerimiento_detalle_id: string | null
          cantidad: number
          creado_en: string
          actualizado_en: string
          precio_unitario: number | null
          material_id: string | null
          precio_con_igv: number | null
          no_llega: number
          no_llega_en: string | null
          no_llega_por: string | null
          no_llega_motivo: string | null
        }
        Insert: {
          id?: string
          orden_compra_id: string
          requerimiento_id?: string | null
          requerimiento_detalle_id?: string | null
          cantidad: number
          creado_en?: string
          actualizado_en?: string
          precio_unitario?: number | null
          material_id?: string | null
          precio_con_igv?: number | null
          no_llega?: number
          no_llega_en?: string | null
          no_llega_por?: string | null
          no_llega_motivo?: string | null
        }
        Update: {
          id?: string
          orden_compra_id?: string
          requerimiento_id?: string | null
          requerimiento_detalle_id?: string | null
          cantidad?: number
          creado_en?: string
          actualizado_en?: string
          precio_unitario?: number | null
          material_id?: string | null
          precio_con_igv?: number | null
          no_llega?: number
          no_llega_en?: string | null
          no_llega_por?: string | null
          no_llega_motivo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_oc_material_req_linea"
            columns: ["requerimiento_detalle_id", "requerimiento_id"]
            isOneToOne: false
            referencedRelation: "requerimiento_material_detalles"
            referencedColumns: ["id", "requerimiento_id"]
          },
          {
            foreignKeyName: "orden_compra_material_detalles_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orden_compra_material_detalles_no_llega_por_fkey"
            columns: ["no_llega_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orden_compra_material_detalles_orden_compra_id_fkey"
            columns: ["orden_compra_id"]
            isOneToOne: false
            referencedRelation: "ordenes_compra_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orden_compra_material_detalles_requerimiento_detalle_id_fkey"
            columns: ["requerimiento_detalle_id"]
            isOneToOne: false
            referencedRelation: "requerimiento_material_detalles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orden_compra_material_detalles_requerimiento_id_fkey"
            columns: ["requerimiento_id"]
            isOneToOne: false
            referencedRelation: "requerimientos_materiales"
            referencedColumns: ["id"]
          }
        ]
      }
      orden_tributo_avisos: {
        Row: {
          id: string
          orden_id: string
          dias: number
          dia_revision: string
          avisados: number
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_id: string
          dias: number
          dia_revision: string
          avisados?: number
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_id?: string
          dias?: number
          dia_revision?: string
          avisados?: number
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "orden_tributo_avisos_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_tributo"
            referencedColumns: ["id"]
          }
        ]
      }
      ordenes_compra_materiales: {
        Row: {
          id: string
          requerimiento_id: string | null
          proveedor: string
          referencia: string
          fecha_estimada: string | null
          creado_por: string
          creado_en: string
          actualizado_en: string
          entregado_almacen_en: string | null
          entregado_almacen_por: string | null
          condicion_pago: string
          dias_credito: number
          moneda: string
          proveedor_id: string | null
          aprobacion: string
          monto_pen: number | null
          aprobacion_pedida_en: string | null
          aprobado_por: string | null
          aprobado_en: string | null
          monto_aprobado_pen: number | null
          rechazado_por: string | null
          rechazado_en: string | null
          motivo_rechazo: string | null
          lineas_rechazadas: Json | null
          origen: string
          numero: string | null
          motivo: string | null
          recojo: string | null
          recojo_pedido_en: string | null
          recojo_pedido_por: string | null
          recogido_en: string | null
          recogido_por: string | null
          dejado_en: string | null
          dejado_por: string | null
          con_factura: boolean
          codigo_interno: string | null
          en_recojo_en: string | null
          en_recojo_por: string | null
          pago_en_tesoreria: boolean
          anulada_por: string | null
          anulada_en: string | null
          motivo_anulacion: string | null
          lineas_anuladas: Json | null
          area_id: string | null
          recibida_en: string | null
          recibida_por: string | null
        }
        Insert: {
          id?: string
          requerimiento_id?: string | null
          proveedor: string
          referencia: string
          fecha_estimada?: string | null
          creado_por?: string
          creado_en?: string
          actualizado_en?: string
          entregado_almacen_en?: string | null
          entregado_almacen_por?: string | null
          condicion_pago?: string
          dias_credito?: number
          moneda?: string
          proveedor_id?: string | null
          aprobacion?: string
          monto_pen?: number | null
          aprobacion_pedida_en?: string | null
          aprobado_por?: string | null
          aprobado_en?: string | null
          monto_aprobado_pen?: number | null
          rechazado_por?: string | null
          rechazado_en?: string | null
          motivo_rechazo?: string | null
          lineas_rechazadas?: Json | null
          origen?: string
          numero?: string | null
          motivo?: string | null
          recojo?: string | null
          recojo_pedido_en?: string | null
          recojo_pedido_por?: string | null
          recogido_en?: string | null
          recogido_por?: string | null
          dejado_en?: string | null
          dejado_por?: string | null
          con_factura?: boolean
          codigo_interno?: string | null
          en_recojo_en?: string | null
          en_recojo_por?: string | null
          pago_en_tesoreria?: boolean
          anulada_por?: string | null
          anulada_en?: string | null
          motivo_anulacion?: string | null
          lineas_anuladas?: Json | null
          area_id?: string | null
          recibida_en?: string | null
          recibida_por?: string | null
        }
        Update: {
          id?: string
          requerimiento_id?: string | null
          proveedor?: string
          referencia?: string
          fecha_estimada?: string | null
          creado_por?: string
          creado_en?: string
          actualizado_en?: string
          entregado_almacen_en?: string | null
          entregado_almacen_por?: string | null
          condicion_pago?: string
          dias_credito?: number
          moneda?: string
          proveedor_id?: string | null
          aprobacion?: string
          monto_pen?: number | null
          aprobacion_pedida_en?: string | null
          aprobado_por?: string | null
          aprobado_en?: string | null
          monto_aprobado_pen?: number | null
          rechazado_por?: string | null
          rechazado_en?: string | null
          motivo_rechazo?: string | null
          lineas_rechazadas?: Json | null
          origen?: string
          numero?: string | null
          motivo?: string | null
          recojo?: string | null
          recojo_pedido_en?: string | null
          recojo_pedido_por?: string | null
          recogido_en?: string | null
          recogido_por?: string | null
          dejado_en?: string | null
          dejado_por?: string | null
          con_factura?: boolean
          codigo_interno?: string | null
          en_recojo_en?: string | null
          en_recojo_por?: string | null
          pago_en_tesoreria?: boolean
          anulada_por?: string | null
          anulada_en?: string | null
          motivo_anulacion?: string | null
          lineas_anuladas?: Json | null
          area_id?: string | null
          recibida_en?: string | null
          recibida_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ordenes_compra_materiales_anulada_por_fkey"
            columns: ["anulada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_compra_materiales_aprobado_por_fkey"
            columns: ["aprobado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_compra_materiales_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_compra_materiales_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_compra_materiales_dejado_por_fkey"
            columns: ["dejado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_compra_materiales_en_recojo_por_fkey"
            columns: ["en_recojo_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_compra_materiales_entregado_almacen_por_fkey"
            columns: ["entregado_almacen_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_compra_materiales_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_compra_materiales_rechazado_por_fkey"
            columns: ["rechazado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_compra_materiales_recibida_por_fkey"
            columns: ["recibida_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_compra_materiales_recogido_por_fkey"
            columns: ["recogido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_compra_materiales_recojo_pedido_por_fkey"
            columns: ["recojo_pedido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_compra_materiales_requerimiento_id_fkey"
            columns: ["requerimiento_id"]
            isOneToOne: false
            referencedRelation: "requerimientos_materiales"
            referencedColumns: ["id"]
          }
        ]
      }
      ordenes_servicio: {
        Row: {
          id: string
          numero: string
          proveedor_id: string
          proveedor: string
          orden_id: string | null
          area_id: string | null
          descripcion: string
          referencia: string | null
          fecha_inicio: string | null
          fecha_fin: string | null
          moneda: string
          monto: number
          monto_pen: number | null
          condicion_pago: string
          dias_credito: number
          aprobacion: string
          aprobado_por: string | null
          aprobado_en: string | null
          rechazado_por: string | null
          rechazado_en: string | null
          motivo_rechazo: string | null
          estado: string
          iniciado_en: string | null
          conformidad_por: string | null
          conformidad_en: string | null
          observacion_conformidad: string | null
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_por: string
          creado_en: string
          actualizado_en: string
          codigo_interno: string | null
          detraccion_afecta: boolean | null
          detraccion_codigo: string | null
          detraccion_porcentaje: number | null
          detraccion_minimo: number | null
          detraccion_motivo: string | null
          detraccion_monto: number | null
          fecha_cambio: string | null
          lleva_igv: boolean
          aprobada_con_igv: boolean | null
          total_con_igv_pen: number | null
        }
        Insert: {
          id?: string
          numero: string
          proveedor_id: string
          proveedor: string
          orden_id?: string | null
          area_id?: string | null
          descripcion: string
          referencia?: string | null
          fecha_inicio?: string | null
          fecha_fin?: string | null
          moneda?: string
          monto: number
          monto_pen?: number | null
          condicion_pago?: string
          dias_credito?: number
          aprobacion?: string
          aprobado_por?: string | null
          aprobado_en?: string | null
          rechazado_por?: string | null
          rechazado_en?: string | null
          motivo_rechazo?: string | null
          estado?: string
          iniciado_en?: string | null
          conformidad_por?: string | null
          conformidad_en?: string | null
          observacion_conformidad?: string | null
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_por?: string
          creado_en?: string
          actualizado_en?: string
          codigo_interno?: string | null
          detraccion_afecta?: boolean | null
          detraccion_codigo?: string | null
          detraccion_porcentaje?: number | null
          detraccion_minimo?: number | null
          detraccion_motivo?: string | null
          fecha_cambio?: string | null
          lleva_igv?: boolean
          aprobada_con_igv?: boolean | null
        }
        Update: {
          id?: string
          numero?: string
          proveedor_id?: string
          proveedor?: string
          orden_id?: string | null
          area_id?: string | null
          descripcion?: string
          referencia?: string | null
          fecha_inicio?: string | null
          fecha_fin?: string | null
          moneda?: string
          monto?: number
          monto_pen?: number | null
          condicion_pago?: string
          dias_credito?: number
          aprobacion?: string
          aprobado_por?: string | null
          aprobado_en?: string | null
          rechazado_por?: string | null
          rechazado_en?: string | null
          motivo_rechazo?: string | null
          estado?: string
          iniciado_en?: string | null
          conformidad_por?: string | null
          conformidad_en?: string | null
          observacion_conformidad?: string | null
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_por?: string
          creado_en?: string
          actualizado_en?: string
          codigo_interno?: string | null
          detraccion_afecta?: boolean | null
          detraccion_codigo?: string | null
          detraccion_porcentaje?: number | null
          detraccion_minimo?: number | null
          detraccion_motivo?: string | null
          fecha_cambio?: string | null
          lleva_igv?: boolean
          aprobada_con_igv?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "ordenes_servicio_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_servicio_aprobado_por_fkey"
            columns: ["aprobado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_servicio_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_servicio_conformidad_por_fkey"
            columns: ["conformidad_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_servicio_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_servicio_detraccion_codigo_fkey"
            columns: ["detraccion_codigo"]
            isOneToOne: false
            referencedRelation: "detracciones_servicio"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "ordenes_servicio_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_servicio_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_servicio_rechazado_por_fkey"
            columns: ["rechazado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ordenes_trabajo: {
        Row: {
          id: string
          numero: string
          cliente_id: string | null
          unidad_id: string | null
          tipo_carroceria_id: string | null
          sede_id: string
          tipo_trabajo: Database["public"]["Enums"]["tipo_trabajo_ot"]
          estado: Database["public"]["Enums"]["estado_ot"]
          prioridad: Database["public"]["Enums"]["prioridad_ot"]
          descripcion: string
          especificaciones_tecnicas: string | null
          datos_tecnicos: Json
          fecha_registro: string
          fecha_inicio_programada: string | null
          fecha_fin_programada: string | null
          fecha_entrega_comprometida: string | null
          fecha_inicio_real: string | null
          fecha_fin_real: string | null
          responsable_id: string | null
          supervisor_id: string | null
          avance_porcentaje: number
          horas_estimadas: number
          horas_reales: number
          motivo_pausa: string | null
          motivo_anulacion: string | null
          observaciones: string | null
          creado_por: string | null
          creado_en: string
          actualizado_en: string
          largo_m: number | null
          ancho_m: number | null
          alto_m: number | null
          capacidad_carga: string | null
          ruedas: string | null
          tipo_llantas: string | null
          cantidad_ejes: number | null
          tipo_suspension: string | null
          colores: string | null
          caracteristicas_especiales: string | null
          encargado_produccion_id: string | null
          correo_contacto: string | null
          abierta_en_taller: boolean
          cotizacion_pdf_id: string | null
          tipo_unidad: Database["public"]["Enums"]["tipo_unidad_carroceria"] | null
          diseno_lider_id: string | null
          diseno_lider_entrega_nombre: string | null
          plan_etapas_manual: boolean
          numero_de_unidad: number | null
          estado_segun: string | null
          estado_segun_detalle: string | null
          estado_desde: string | null
        }
        Insert: {
          id?: string
          numero?: string
          cliente_id?: string | null
          unidad_id?: string | null
          tipo_carroceria_id?: string | null
          sede_id: string
          tipo_trabajo?: Database["public"]["Enums"]["tipo_trabajo_ot"]
          estado?: Database["public"]["Enums"]["estado_ot"]
          prioridad?: Database["public"]["Enums"]["prioridad_ot"]
          descripcion: string
          especificaciones_tecnicas?: string | null
          datos_tecnicos?: Json
          fecha_registro?: string
          fecha_inicio_programada?: string | null
          fecha_fin_programada?: string | null
          fecha_entrega_comprometida?: string | null
          fecha_inicio_real?: string | null
          fecha_fin_real?: string | null
          responsable_id?: string | null
          supervisor_id?: string | null
          avance_porcentaje?: number
          horas_estimadas?: number
          horas_reales?: number
          motivo_pausa?: string | null
          motivo_anulacion?: string | null
          observaciones?: string | null
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          largo_m?: number | null
          ancho_m?: number | null
          alto_m?: number | null
          capacidad_carga?: string | null
          ruedas?: string | null
          tipo_llantas?: string | null
          cantidad_ejes?: number | null
          tipo_suspension?: string | null
          colores?: string | null
          caracteristicas_especiales?: string | null
          encargado_produccion_id?: string | null
          correo_contacto?: string | null
          abierta_en_taller?: boolean
          cotizacion_pdf_id?: string | null
          tipo_unidad?: Database["public"]["Enums"]["tipo_unidad_carroceria"] | null
          diseno_lider_id?: string | null
          diseno_lider_entrega_nombre?: string | null
          plan_etapas_manual?: boolean
          numero_de_unidad?: number | null
          estado_segun?: string | null
          estado_segun_detalle?: string | null
          estado_desde?: string | null
        }
        Update: {
          id?: string
          numero?: string
          cliente_id?: string | null
          unidad_id?: string | null
          tipo_carroceria_id?: string | null
          sede_id?: string
          tipo_trabajo?: Database["public"]["Enums"]["tipo_trabajo_ot"]
          estado?: Database["public"]["Enums"]["estado_ot"]
          prioridad?: Database["public"]["Enums"]["prioridad_ot"]
          descripcion?: string
          especificaciones_tecnicas?: string | null
          datos_tecnicos?: Json
          fecha_registro?: string
          fecha_inicio_programada?: string | null
          fecha_fin_programada?: string | null
          fecha_entrega_comprometida?: string | null
          fecha_inicio_real?: string | null
          fecha_fin_real?: string | null
          responsable_id?: string | null
          supervisor_id?: string | null
          avance_porcentaje?: number
          horas_estimadas?: number
          horas_reales?: number
          motivo_pausa?: string | null
          motivo_anulacion?: string | null
          observaciones?: string | null
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          largo_m?: number | null
          ancho_m?: number | null
          alto_m?: number | null
          capacidad_carga?: string | null
          ruedas?: string | null
          tipo_llantas?: string | null
          cantidad_ejes?: number | null
          tipo_suspension?: string | null
          colores?: string | null
          caracteristicas_especiales?: string | null
          encargado_produccion_id?: string | null
          correo_contacto?: string | null
          abierta_en_taller?: boolean
          cotizacion_pdf_id?: string | null
          tipo_unidad?: Database["public"]["Enums"]["tipo_unidad_carroceria"] | null
          diseno_lider_id?: string | null
          diseno_lider_entrega_nombre?: string | null
          plan_etapas_manual?: boolean
          numero_de_unidad?: number | null
          estado_segun?: string | null
          estado_segun_detalle?: string | null
          estado_desde?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ordenes_trabajo_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_trabajo_cotizacion_pdf_id_fkey"
            columns: ["cotizacion_pdf_id"]
            isOneToOne: false
            referencedRelation: "cotizaciones_pdf"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_trabajo_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_trabajo_diseno_lider_id_fkey"
            columns: ["diseno_lider_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_trabajo_encargado_produccion_id_fkey"
            columns: ["encargado_produccion_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_trabajo_responsable_id_fkey"
            columns: ["responsable_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_trabajo_sede_id_fkey"
            columns: ["sede_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_trabajo_supervisor_id_fkey"
            columns: ["supervisor_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_trabajo_tipo_carroceria_id_fkey"
            columns: ["tipo_carroceria_id"]
            isOneToOne: false
            referencedRelation: "tipos_carroceria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_trabajo_unidad_id_fkey"
            columns: ["unidad_id"]
            isOneToOne: false
            referencedRelation: "unidades"
            referencedColumns: ["id"]
          }
        ]
      }
      ordenes_tributo: {
        Row: {
          id: string
          numero: string
          tributo: string
          detalle: string | null
          periodo: string
          monto: number
          vence: string
          nota: string | null
          declaracion_ruta: string
          declaracion_mime: string
          declaracion_tamano: number
          corrige_a: string | null
          estado: string
          motivo_rechazo: string | null
          decidida_por: string | null
          decidida_en: string | null
          emitida_por: string
          anulada_por: string | null
          anulada_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
          compensada_el: string | null
          compensacion_numero: string | null
          compensacion_ruta: string | null
          compensacion_mime: string | null
          compensacion_tamano: number | null
        }
        Insert: {
          id?: string
          numero: string
          tributo: string
          detalle?: string | null
          periodo: string
          monto: number
          vence: string
          nota?: string | null
          declaracion_ruta: string
          declaracion_mime: string
          declaracion_tamano: number
          corrige_a?: string | null
          estado?: string
          motivo_rechazo?: string | null
          decidida_por?: string | null
          decidida_en?: string | null
          emitida_por?: string
          anulada_por?: string | null
          anulada_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          compensada_el?: string | null
          compensacion_numero?: string | null
          compensacion_ruta?: string | null
          compensacion_mime?: string | null
          compensacion_tamano?: number | null
        }
        Update: {
          id?: string
          numero?: string
          tributo?: string
          detalle?: string | null
          periodo?: string
          monto?: number
          vence?: string
          nota?: string | null
          declaracion_ruta?: string
          declaracion_mime?: string
          declaracion_tamano?: number
          corrige_a?: string | null
          estado?: string
          motivo_rechazo?: string | null
          decidida_por?: string | null
          decidida_en?: string | null
          emitida_por?: string
          anulada_por?: string | null
          anulada_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          compensada_el?: string | null
          compensacion_numero?: string | null
          compensacion_ruta?: string | null
          compensacion_mime?: string | null
          compensacion_tamano?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ordenes_tributo_anulada_por_fkey"
            columns: ["anulada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_tributo_corrige_a_fkey"
            columns: ["corrige_a"]
            isOneToOne: false
            referencedRelation: "ordenes_tributo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_tributo_decidida_por_fkey"
            columns: ["decidida_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_tributo_emitida_por_fkey"
            columns: ["emitida_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ordenes_tributo_pagos: {
        Row: {
          id: string
          orden_id: string
          fecha_pago: string
          monto: number
          operacion: string
          constancia_ruta: string
          constancia_mime: string
          constancia_tamano: number
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_id: string
          fecha_pago: string
          monto: number
          operacion: string
          constancia_ruta: string
          constancia_mime: string
          constancia_tamano: number
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_id?: string
          fecha_pago?: string
          monto?: number
          operacion?: string
          constancia_ruta?: string
          constancia_mime?: string
          constancia_tamano?: number
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ordenes_tributo_pagos_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_tributo_pagos_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_tributo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_tributo_pagos_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_accesorios: {
        Row: {
          id: string
          orden_id: string
          orden: number
          cantidad: number
          unidad: string
          descripcion: string
          incluye_el_accesorio: boolean
          verificado: boolean
          verificado_por: string | null
          verificado_en: string | null
          observacion: string | null
          creado_en: string
          actualizado_en: string
          vuelve_a_revisarse_desde: string | null
        }
        Insert: {
          id?: string
          orden_id: string
          orden?: number
          cantidad?: number
          unidad?: string
          descripcion: string
          incluye_el_accesorio?: boolean
          verificado?: boolean
          verificado_por?: string | null
          verificado_en?: string | null
          observacion?: string | null
          creado_en?: string
          actualizado_en?: string
          vuelve_a_revisarse_desde?: string | null
        }
        Update: {
          id?: string
          orden_id?: string
          orden?: number
          cantidad?: number
          unidad?: string
          descripcion?: string
          incluye_el_accesorio?: boolean
          verificado?: boolean
          verificado_por?: string | null
          verificado_en?: string | null
          observacion?: string | null
          creado_en?: string
          actualizado_en?: string
          vuelve_a_revisarse_desde?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ot_accesorios_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_accesorios_verificado_por_fkey"
            columns: ["verificado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_actividad_avances: {
        Row: {
          id: string
          actividad_id: string
          orden_id: string
          fecha: string
          avance_pct: number
          nota: string | null
          reportado_por: string | null
          creado_en: string
          actualizado_en: string
          revision: Database["public"]["Enums"]["estado_revision"]
          revisado_por: string | null
          revisado_en: string | null
          observacion: string | null
          corregido_en: string | null
          foto_ruta: string | null
          materiales_usados: Json
        }
        Insert: {
          id?: string
          actividad_id: string
          orden_id: string
          fecha?: string
          avance_pct: number
          nota?: string | null
          reportado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          revision?: Database["public"]["Enums"]["estado_revision"]
          revisado_por?: string | null
          revisado_en?: string | null
          observacion?: string | null
          corregido_en?: string | null
          foto_ruta?: string | null
          materiales_usados?: Json
        }
        Update: {
          id?: string
          actividad_id?: string
          orden_id?: string
          fecha?: string
          avance_pct?: number
          nota?: string | null
          reportado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          revision?: Database["public"]["Enums"]["estado_revision"]
          revisado_por?: string | null
          revisado_en?: string | null
          observacion?: string | null
          corregido_en?: string | null
          foto_ruta?: string | null
          materiales_usados?: Json
        }
        Relationships: [
          {
            foreignKeyName: "fk_avance_actividad"
            columns: ["actividad_id", "orden_id"]
            isOneToOne: false
            referencedRelation: "ot_actividades"
            referencedColumns: ["id", "orden_id"]
          },
          {
            foreignKeyName: "ot_actividad_avances_reportado_por_fkey"
            columns: ["reportado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_actividad_avances_revisado_por_fkey"
            columns: ["revisado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_actividades: {
        Row: {
          id: string
          orden_id: string
          area_id: string
          orden_secuencia: number
          nombre: string
          detalle: string | null
          referencia: string | null
          peso_pct: number
          creado_por: string | null
          creado_en: string
          actualizado_en: string
          fecha_inicio_plan: string | null
          fecha_fin_plan: string | null
          etapa_id: string | null
        }
        Insert: {
          id?: string
          orden_id: string
          area_id: string
          orden_secuencia?: number
          nombre: string
          detalle?: string | null
          referencia?: string | null
          peso_pct?: number
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          fecha_inicio_plan?: string | null
          fecha_fin_plan?: string | null
          etapa_id?: string | null
        }
        Update: {
          id?: string
          orden_id?: string
          area_id?: string
          orden_secuencia?: number
          nombre?: string
          detalle?: string | null
          referencia?: string | null
          peso_pct?: number
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          fecha_inicio_plan?: string | null
          fecha_fin_plan?: string | null
          etapa_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_ot_actividad_etapa_orden"
            columns: ["etapa_id", "orden_id"]
            isOneToOne: false
            referencedRelation: "ot_etapas"
            referencedColumns: ["id", "orden_id"]
          },
          {
            foreignKeyName: "ot_actividades_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_actividades_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_actividades_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_adjuntos: {
        Row: {
          id: string
          orden_id: string
          tipo: string
          nombre_archivo: string
          ruta_storage: string
          mime_type: string | null
          tamano_bytes: number | null
          subido_por: string | null
          creado_en: string
          actualizado_en: string
          parte: string | null
        }
        Insert: {
          id?: string
          orden_id: string
          tipo?: string
          nombre_archivo: string
          ruta_storage: string
          mime_type?: string | null
          tamano_bytes?: number | null
          subido_por?: string | null
          creado_en?: string
          actualizado_en?: string
          parte?: string | null
        }
        Update: {
          id?: string
          orden_id?: string
          tipo?: string
          nombre_archivo?: string
          ruta_storage?: string
          mime_type?: string | null
          tamano_bytes?: number | null
          subido_por?: string | null
          creado_en?: string
          actualizado_en?: string
          parte?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ot_adjuntos_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_adjuntos_subido_por_fkey"
            columns: ["subido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_avance_fotos: {
        Row: {
          id: string
          avance_id: string
          bucket: string
          ruta_storage: string
          nombre_archivo: string
          mime_type: string | null
          tamano_bytes: number | null
          pie: string | null
          orden_visual: number
          creado_en: string
        }
        Insert: {
          id?: string
          avance_id: string
          bucket?: string
          ruta_storage: string
          nombre_archivo: string
          mime_type?: string | null
          tamano_bytes?: number | null
          pie?: string | null
          orden_visual?: number
          creado_en?: string
        }
        Update: {
          id?: string
          avance_id?: string
          bucket?: string
          ruta_storage?: string
          nombre_archivo?: string
          mime_type?: string | null
          tamano_bytes?: number | null
          pie?: string | null
          orden_visual?: number
          creado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ot_avance_fotos_avance_id_fkey"
            columns: ["avance_id"]
            isOneToOne: false
            referencedRelation: "ot_avances"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_avances: {
        Row: {
          id: string
          orden_id: string
          etapa_id: string | null
          fecha: string
          descripcion: string
          avance_porcentaje: number | null
          impedimento: string | null
          registrado_por: string | null
          creado_en: string
          actualizado_en: string
          revision: Database["public"]["Enums"]["estado_revision"]
          revisado_por: string | null
          revisado_en: string | null
          observacion: string | null
          corregido_en: string | null
        }
        Insert: {
          id?: string
          orden_id: string
          etapa_id?: string | null
          fecha?: string
          descripcion: string
          avance_porcentaje?: number | null
          impedimento?: string | null
          registrado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          revision?: Database["public"]["Enums"]["estado_revision"]
          revisado_por?: string | null
          revisado_en?: string | null
          observacion?: string | null
          corregido_en?: string | null
        }
        Update: {
          id?: string
          orden_id?: string
          etapa_id?: string | null
          fecha?: string
          descripcion?: string
          avance_porcentaje?: number | null
          impedimento?: string | null
          registrado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          revision?: Database["public"]["Enums"]["estado_revision"]
          revisado_por?: string | null
          revisado_en?: string | null
          observacion?: string | null
          corregido_en?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_avance_etapa_de_la_orden"
            columns: ["etapa_id", "orden_id"]
            isOneToOne: false
            referencedRelation: "ot_etapas"
            referencedColumns: ["id", "orden_id"]
          },
          {
            foreignKeyName: "ot_avances_etapa_id_fkey"
            columns: ["etapa_id"]
            isOneToOne: false
            referencedRelation: "ot_etapas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_avances_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_avances_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_avances_revisado_por_fkey"
            columns: ["revisado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_bitacora: {
        Row: {
          id: string
          orden_id: string
          etapa_id: string | null
          tipo_evento: Database["public"]["Enums"]["tipo_evento_ot"]
          descripcion: string
          datos: Json
          usuario_id: string | null
          creado_en: string
        }
        Insert: {
          id?: string
          orden_id: string
          etapa_id?: string | null
          tipo_evento: Database["public"]["Enums"]["tipo_evento_ot"]
          descripcion: string
          datos?: Json
          usuario_id?: string | null
          creado_en?: string
        }
        Update: {
          id?: string
          orden_id?: string
          etapa_id?: string | null
          tipo_evento?: Database["public"]["Enums"]["tipo_evento_ot"]
          descripcion?: string
          datos?: Json
          usuario_id?: string | null
          creado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ot_bitacora_etapa_id_fkey"
            columns: ["etapa_id"]
            isOneToOne: false
            referencedRelation: "ot_etapas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_bitacora_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_bitacora_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_cambio_de_accesorios_frentes: {
        Row: {
          id: string
          cambio_id: string
          frente: string
          nombre: string
          enterado_por: string | null
          enterado_en: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          cambio_id: string
          frente: string
          nombre: string
          enterado_por?: string | null
          enterado_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          cambio_id?: string
          frente?: string
          nombre?: string
          enterado_por?: string | null
          enterado_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ot_cambio_de_accesorios_frentes_cambio_id_fkey"
            columns: ["cambio_id"]
            isOneToOne: false
            referencedRelation: "ot_cambios_de_accesorios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_cambio_de_accesorios_frentes_enterado_por_fkey"
            columns: ["enterado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_cambio_de_cliente_frentes: {
        Row: {
          id: string
          cambio_id: string
          frente: string
          nombre: string
          enterado_por: string | null
          enterado_en: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          cambio_id: string
          frente: string
          nombre: string
          enterado_por?: string | null
          enterado_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          cambio_id?: string
          frente?: string
          nombre?: string
          enterado_por?: string | null
          enterado_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ot_cambio_de_cliente_frentes_cambio_id_fkey"
            columns: ["cambio_id"]
            isOneToOne: false
            referencedRelation: "ot_cambios_de_cliente"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_cambio_de_cliente_frentes_enterado_por_fkey"
            columns: ["enterado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_cambios_de_accesorios: {
        Row: {
          id: string
          orden_id: string
          version: number
          correccion_id: string | null
          motivo: string
          cambios: Json
          aviso: string
          huella: string
          creado_por: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_id: string
          version: number
          correccion_id?: string | null
          motivo: string
          cambios: Json
          aviso: string
          huella: string
          creado_por: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_id?: string
          version?: number
          correccion_id?: string | null
          motivo?: string
          cambios?: Json
          aviso?: string
          huella?: string
          creado_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ot_cambios_de_accesorios_correccion_id_fkey"
            columns: ["correccion_id"]
            isOneToOne: false
            referencedRelation: "ot_ficha_correcciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_cambios_de_accesorios_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_cambios_de_accesorios_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_cambios_de_cliente: {
        Row: {
          id: string
          orden_id: string
          tipo: string
          cliente_antes_id: string | null
          cliente_antes: string
          cliente_despues_id: string
          cliente_despues: string
          cotizacion_antes_id: string | null
          cotizacion_despues_id: string
          fecha_entrega_antes: string | null
          fecha_entrega_despues: string | null
          motivo: string
          aviso: string
          creado_por: string
          creado_en: string
          actualizado_en: string
          pdf_adjunto_id: string | null
          pareja_id: string | null
        }
        Insert: {
          id?: string
          orden_id: string
          tipo?: string
          cliente_antes_id?: string | null
          cliente_antes: string
          cliente_despues_id: string
          cliente_despues: string
          cotizacion_antes_id?: string | null
          cotizacion_despues_id: string
          fecha_entrega_antes?: string | null
          fecha_entrega_despues?: string | null
          motivo: string
          aviso: string
          creado_por: string
          creado_en?: string
          actualizado_en?: string
          pdf_adjunto_id?: string | null
          pareja_id?: string | null
        }
        Update: {
          id?: string
          orden_id?: string
          tipo?: string
          cliente_antes_id?: string | null
          cliente_antes?: string
          cliente_despues_id?: string
          cliente_despues?: string
          cotizacion_antes_id?: string | null
          cotizacion_despues_id?: string
          fecha_entrega_antes?: string | null
          fecha_entrega_despues?: string | null
          motivo?: string
          aviso?: string
          creado_por?: string
          creado_en?: string
          actualizado_en?: string
          pdf_adjunto_id?: string | null
          pareja_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ot_cambios_de_cliente_cliente_antes_id_fkey"
            columns: ["cliente_antes_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_cambios_de_cliente_cliente_despues_id_fkey"
            columns: ["cliente_despues_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_cambios_de_cliente_cotizacion_antes_id_fkey"
            columns: ["cotizacion_antes_id"]
            isOneToOne: false
            referencedRelation: "cotizaciones_pdf"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_cambios_de_cliente_cotizacion_despues_id_fkey"
            columns: ["cotizacion_despues_id"]
            isOneToOne: false
            referencedRelation: "cotizaciones_pdf"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_cambios_de_cliente_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_cambios_de_cliente_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_cambios_de_cliente_pareja_id_fkey"
            columns: ["pareja_id"]
            isOneToOne: false
            referencedRelation: "ot_cambios_de_cliente"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_cambios_de_cliente_pdf_adjunto_id_fkey"
            columns: ["pdf_adjunto_id"]
            isOneToOne: false
            referencedRelation: "ot_adjuntos"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_checklists: {
        Row: {
          id: string
          orden_id: string
          tipo: string
          identidad_verificada: boolean
          documentos_verificados: boolean
          materiales_verificados: boolean
          condicion_verificada: boolean
          observacion: string
          registrado_por: string
          completado_en: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_id: string
          tipo: string
          identidad_verificada?: boolean
          documentos_verificados?: boolean
          materiales_verificados?: boolean
          condicion_verificada?: boolean
          observacion?: string
          registrado_por?: string
          completado_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_id?: string
          tipo?: string
          identidad_verificada?: boolean
          documentos_verificados?: boolean
          materiales_verificados?: boolean
          condicion_verificada?: boolean
          observacion?: string
          registrado_por?: string
          completado_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ot_checklists_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_checklists_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_cierres_costo: {
        Row: {
          id: string
          orden_id: string
          costo_pen: number
          lineas: Json
          nota: string
          cerrado_por: string
          cerrado_en: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_id: string
          costo_pen: number
          lineas: Json
          nota?: string
          cerrado_por?: string
          cerrado_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_id?: string
          costo_pen?: number
          lineas?: Json
          nota?: string
          cerrado_por?: string
          cerrado_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ot_cierres_costo_cerrado_por_fkey"
            columns: ["cerrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_cierres_costo_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: true
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_control_vehicular: {
        Row: {
          id: string
          orden_id: string
          placa: string
          marca: string
          conductor_ingreso: string
          dni_ingreso: string
          fecha_ingreso: string | null
          combustible_ingreso: string
          conductor_salida: string
          dni_salida: string
          fecha_salida: string | null
          combustible_salida: string
          adicionales: string
          trabajos: string
          observacion_ingreso: string
          observacion_salida: string
          items: Json
          ingreso_cerrado_en: string | null
          salida_cerrada_en: string | null
          escaneo_ruta: string | null
          escaneo_nombre: string | null
          registrado_por: string
          actualizado_por: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_id: string
          placa?: string
          marca?: string
          conductor_ingreso?: string
          dni_ingreso?: string
          fecha_ingreso?: string | null
          combustible_ingreso?: string
          conductor_salida?: string
          dni_salida?: string
          fecha_salida?: string | null
          combustible_salida?: string
          adicionales?: string
          trabajos?: string
          observacion_ingreso?: string
          observacion_salida?: string
          items?: Json
          ingreso_cerrado_en?: string | null
          salida_cerrada_en?: string | null
          escaneo_ruta?: string | null
          escaneo_nombre?: string | null
          registrado_por?: string
          actualizado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_id?: string
          placa?: string
          marca?: string
          conductor_ingreso?: string
          dni_ingreso?: string
          fecha_ingreso?: string | null
          combustible_ingreso?: string
          conductor_salida?: string
          dni_salida?: string
          fecha_salida?: string | null
          combustible_salida?: string
          adicionales?: string
          trabajos?: string
          observacion_ingreso?: string
          observacion_salida?: string
          items?: Json
          ingreso_cerrado_en?: string | null
          salida_cerrada_en?: string | null
          escaneo_ruta?: string | null
          escaneo_nombre?: string | null
          registrado_por?: string
          actualizado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ot_control_vehicular_actualizado_por_fkey"
            columns: ["actualizado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_control_vehicular_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: true
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_control_vehicular_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_emitidas_en_sistema: {
        Row: {
          id: string
          orden_id: string
          plantilla_ficha_id: string | null
          emitida_por: string | null
          emitida_en: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_id: string
          plantilla_ficha_id?: string | null
          emitida_por?: string | null
          emitida_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_id?: string
          plantilla_ficha_id?: string | null
          emitida_por?: string | null
          emitida_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ot_emitidas_en_sistema_emitida_por_fkey"
            columns: ["emitida_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_emitidas_en_sistema_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: true
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_emitidas_en_sistema_plantilla_ficha_id_fkey"
            columns: ["plantilla_ficha_id"]
            isOneToOne: false
            referencedRelation: "plantillas_ficha"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_entregas: {
        Row: {
          id: string
          numero: string
          orden_id: string
          fecha_entrega: string
          recibe_nombre: string
          recibe_documento: string | null
          recibe_cargo: string | null
          conforme: boolean
          observaciones: string | null
          garantia_meses: number
          garantia_vence: string | null
          entregado_por: string | null
          creado_por: string | null
          creado_en: string
          actualizado_en: string
          salida_confirmada_por: string | null
          salida_confirmada_en: string | null
          anulada_en: string | null
          anulada_por: string | null
          motivo_anulacion: string | null
          unidad_ya_entregada: boolean | null
          lo_dijo_su_vehiculo: boolean | null
          constancia_tambien_mal: boolean | null
          ot_venia_de: string | null
        }
        Insert: {
          id?: string
          numero?: string
          orden_id: string
          fecha_entrega?: string
          recibe_nombre: string
          recibe_documento?: string | null
          recibe_cargo?: string | null
          conforme?: boolean
          observaciones?: string | null
          garantia_meses?: number
          entregado_por?: string | null
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          salida_confirmada_por?: string | null
          salida_confirmada_en?: string | null
          anulada_en?: string | null
          anulada_por?: string | null
          motivo_anulacion?: string | null
          unidad_ya_entregada?: boolean | null
          lo_dijo_su_vehiculo?: boolean | null
          constancia_tambien_mal?: boolean | null
          ot_venia_de?: string | null
        }
        Update: {
          id?: string
          numero?: string
          orden_id?: string
          fecha_entrega?: string
          recibe_nombre?: string
          recibe_documento?: string | null
          recibe_cargo?: string | null
          conforme?: boolean
          observaciones?: string | null
          garantia_meses?: number
          entregado_por?: string | null
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          salida_confirmada_por?: string | null
          salida_confirmada_en?: string | null
          anulada_en?: string | null
          anulada_por?: string | null
          motivo_anulacion?: string | null
          unidad_ya_entregada?: boolean | null
          lo_dijo_su_vehiculo?: boolean | null
          constancia_tambien_mal?: boolean | null
          ot_venia_de?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ot_entregas_anulada_por_fkey"
            columns: ["anulada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_entregas_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_entregas_entregado_por_fkey"
            columns: ["entregado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_entregas_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_entregas_salida_confirmada_por_fkey"
            columns: ["salida_confirmada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_equipo_diseno: {
        Row: {
          id: string
          orden_id: string
          nombre: string
          funcion: string
          creado_por: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_id: string
          nombre: string
          funcion: string
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_id?: string
          nombre?: string
          funcion?: string
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ot_equipo_diseno_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_equipo_diseno_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_estados_por_revisar: {
        Row: {
          id: number
          anotado_en: string
        }
        Insert: {
          id?: number
          anotado_en?: string
        }
        Update: {
          id?: number
          anotado_en?: string
        }
        Relationships: []
      }
      ot_estados_sin_poner_al_dia: {
        Row: {
          orden_id: string
          motivo: string
          desde: string
          ultimo_intento: string
          intentos: number
        }
        Insert: {
          orden_id: string
          motivo: string
          desde?: string
          ultimo_intento?: string
          intentos?: number
        }
        Update: {
          orden_id?: string
          motivo?: string
          desde?: string
          ultimo_intento?: string
          intentos?: number
        }
        Relationships: [
          {
            foreignKeyName: "ot_estados_sin_poner_al_dia_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: true
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_etapa_reportes: {
        Row: {
          id: string
          etapa_id: string
          orden_id: string
          texto: string
          creado_por: string | null
          creado_en: string
          verificado_por: string | null
          verificado_en: string | null
        }
        Insert: {
          id?: string
          etapa_id: string
          orden_id: string
          texto: string
          creado_por?: string | null
          creado_en?: string
          verificado_por?: string | null
          verificado_en?: string | null
        }
        Update: {
          id?: string
          etapa_id?: string
          orden_id?: string
          texto?: string
          creado_por?: string | null
          creado_en?: string
          verificado_por?: string | null
          verificado_en?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_reporte_etapa"
            columns: ["etapa_id", "orden_id"]
            isOneToOne: false
            referencedRelation: "ot_etapas"
            referencedColumns: ["id", "orden_id"]
          },
          {
            foreignKeyName: "ot_etapa_reportes_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_etapa_reportes_verificado_por_fkey"
            columns: ["verificado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_etapas: {
        Row: {
          id: string
          orden_id: string
          etapa_catalogo_id: string | null
          estado: Database["public"]["Enums"]["estado_etapa_ot"]
          orden_secuencia: number
          avance_porcentaje: number
          fecha_inicio_programada: string | null
          fecha_fin_programada: string | null
          fecha_inicio_real: string | null
          fecha_fin_real: string | null
          horas_estimadas: number
          horas_reales: number
          responsable_id: string | null
          requiere_inspeccion: boolean
          observaciones: string | null
          creado_en: string
          actualizado_en: string
          area_id: string | null
          peso_pct: number | null
          nombre: string | null
        }
        Insert: {
          id?: string
          orden_id: string
          etapa_catalogo_id?: string | null
          estado?: Database["public"]["Enums"]["estado_etapa_ot"]
          orden_secuencia: number
          avance_porcentaje?: number
          fecha_inicio_programada?: string | null
          fecha_fin_programada?: string | null
          fecha_inicio_real?: string | null
          fecha_fin_real?: string | null
          horas_estimadas?: number
          horas_reales?: number
          responsable_id?: string | null
          requiere_inspeccion?: boolean
          observaciones?: string | null
          creado_en?: string
          actualizado_en?: string
          area_id?: string | null
          peso_pct?: number | null
          nombre?: string | null
        }
        Update: {
          id?: string
          orden_id?: string
          etapa_catalogo_id?: string | null
          estado?: Database["public"]["Enums"]["estado_etapa_ot"]
          orden_secuencia?: number
          avance_porcentaje?: number
          fecha_inicio_programada?: string | null
          fecha_fin_programada?: string | null
          fecha_inicio_real?: string | null
          fecha_fin_real?: string | null
          horas_estimadas?: number
          horas_reales?: number
          responsable_id?: string | null
          requiere_inspeccion?: boolean
          observaciones?: string | null
          creado_en?: string
          actualizado_en?: string
          area_id?: string | null
          peso_pct?: number | null
          nombre?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ot_etapas_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_etapas_etapa_catalogo_id_fkey"
            columns: ["etapa_catalogo_id"]
            isOneToOne: false
            referencedRelation: "etapas_catalogo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_etapas_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_etapas_responsable_id_fkey"
            columns: ["responsable_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_ficha_correcciones: {
        Row: {
          id: string
          orden_id: string
          version: number
          motivo: string
          ficha_anterior: Json
          accesorios_anteriores: Json
          adjunto_id: string | null
          corregida_por: string | null
          corregida_en: string
          creado_en: string
          actualizado_en: string
          huella: string | null
        }
        Insert: {
          id?: string
          orden_id: string
          version: number
          motivo: string
          ficha_anterior: Json
          accesorios_anteriores: Json
          adjunto_id?: string | null
          corregida_por?: string | null
          corregida_en?: string
          creado_en?: string
          actualizado_en?: string
          huella?: string | null
        }
        Update: {
          id?: string
          orden_id?: string
          version?: number
          motivo?: string
          ficha_anterior?: Json
          accesorios_anteriores?: Json
          adjunto_id?: string | null
          corregida_por?: string | null
          corregida_en?: string
          creado_en?: string
          actualizado_en?: string
          huella?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ot_ficha_correcciones_adjunto_id_fkey"
            columns: ["adjunto_id"]
            isOneToOne: false
            referencedRelation: "ot_adjuntos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_ficha_correcciones_corregida_por_fkey"
            columns: ["corregida_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_ficha_correcciones_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_ficha_tecnica: {
        Row: {
          id: string
          orden_id: string
          seccion: string
          orden_seccion: number
          orden_linea: number
          etiqueta: string | null
          detalle: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_id: string
          seccion: string
          orden_seccion: number
          orden_linea: number
          etiqueta?: string | null
          detalle: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_id?: string
          seccion?: string
          orden_seccion?: number
          orden_linea?: number
          etiqueta?: string | null
          detalle?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ot_ficha_tecnica_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_garantia_terminada: {
        Row: {
          id: string
          orden_id: string
          terminada_en: string
          terminada_por: string
          nota: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_id: string
          terminada_en?: string
          terminada_por: string
          nota?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_id?: string
          terminada_en?: string
          terminada_por?: string
          nota?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ot_garantia_terminada_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: true
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_garantia_terminada_terminada_por_fkey"
            columns: ["terminada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_gastos_areas: {
        Row: {
          id: string
          orden_id: string
          area_id: string
          tipo: string
          descripcion: string
          fecha: string
          monto: number
          moneda: string
          comprobante_ruta: string
          comprobante_nombre: string
          estado: string
          observacion_revision: string | null
          registrado_por: string
          revisado_por: string | null
          revisado_en: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_id: string
          area_id: string
          tipo: string
          descripcion: string
          fecha: string
          monto: number
          moneda: string
          comprobante_ruta: string
          comprobante_nombre: string
          estado?: string
          observacion_revision?: string | null
          registrado_por?: string
          revisado_por?: string | null
          revisado_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_id?: string
          area_id?: string
          tipo?: string
          descripcion?: string
          fecha?: string
          monto?: number
          moneda?: string
          comprobante_ruta?: string
          comprobante_nombre?: string
          estado?: string
          observacion_revision?: string | null
          registrado_por?: string
          revisado_por?: string | null
          revisado_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ot_gastos_areas_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_gastos_areas_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_gastos_areas_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_gastos_areas_revisado_por_fkey"
            columns: ["revisado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_materiales: {
        Row: {
          id: string
          orden_id: string
          plano_id: string | null
          etapa_id: string | null
          material_id: string
          cantidad: number
          observacion: string | null
          creado_por: string | null
          creado_en: string
          actualizado_en: string
          area_destino: string
        }
        Insert: {
          id?: string
          orden_id: string
          plano_id?: string | null
          etapa_id?: string | null
          material_id: string
          cantidad: number
          observacion?: string | null
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          area_destino?: string
        }
        Update: {
          id?: string
          orden_id?: string
          plano_id?: string | null
          etapa_id?: string | null
          material_id?: string
          cantidad?: number
          observacion?: string | null
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          area_destino?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_ot_material_etapa"
            columns: ["etapa_id", "orden_id"]
            isOneToOne: false
            referencedRelation: "ot_etapas"
            referencedColumns: ["id", "orden_id"]
          },
          {
            foreignKeyName: "fk_ot_material_plano"
            columns: ["plano_id", "orden_id"]
            isOneToOne: false
            referencedRelation: "ot_planos"
            referencedColumns: ["id", "orden_id"]
          },
          {
            foreignKeyName: "ot_materiales_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_materiales_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_materiales_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_mermas: {
        Row: {
          id: string
          orden_id: string
          porcentaje: number
          motivo: string
          registrado_por: string
          registrado_en: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_id: string
          porcentaje: number
          motivo: string
          registrado_por?: string
          registrado_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_id?: string
          porcentaje?: number
          motivo?: string
          registrado_por?: string
          registrado_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ot_mermas_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: true
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_mermas_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_observaciones: {
        Row: {
          id: string
          orden_id: string
          area_id: string
          descripcion: string
          registrado_por: string
          resolucion: string | null
          resuelta_por: string | null
          resuelta_en: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_id: string
          area_id: string
          descripcion: string
          registrado_por?: string
          resolucion?: string | null
          resuelta_por?: string | null
          resuelta_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_id?: string
          area_id?: string
          descripcion?: string
          registrado_por?: string
          resolucion?: string | null
          resuelta_por?: string | null
          resuelta_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ot_observaciones_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_observaciones_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_observaciones_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_observaciones_resuelta_por_fkey"
            columns: ["resuelta_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_piezas: {
        Row: {
          id: string
          plano_id: string
          orden_id: string
          orden_secuencia: number
          numero_pieza: string
          nombre: string
          cantidad: number
          es_ensamble: boolean
          observacion: string | null
          mtz_inicio: string | null
          mtz_habilitado: boolean
          mtz_culminacion: string | null
          mtz_entregado: boolean
          mtz_observacion: string | null
          prd_recepcion: string | null
          prd_recibido: boolean
          prd_inicio: string | null
          prd_armado: boolean
          prd_observacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          plano_id: string
          orden_id: string
          orden_secuencia?: number
          numero_pieza: string
          nombre: string
          cantidad?: number
          es_ensamble?: boolean
          observacion?: string | null
          mtz_inicio?: string | null
          mtz_habilitado?: boolean
          mtz_culminacion?: string | null
          mtz_entregado?: boolean
          mtz_observacion?: string | null
          prd_recepcion?: string | null
          prd_recibido?: boolean
          prd_inicio?: string | null
          prd_armado?: boolean
          prd_observacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          plano_id?: string
          orden_id?: string
          orden_secuencia?: number
          numero_pieza?: string
          nombre?: string
          cantidad?: number
          es_ensamble?: boolean
          observacion?: string | null
          mtz_inicio?: string | null
          mtz_habilitado?: boolean
          mtz_culminacion?: string | null
          mtz_entregado?: boolean
          mtz_observacion?: string | null
          prd_recepcion?: string | null
          prd_recibido?: boolean
          prd_inicio?: string | null
          prd_armado?: boolean
          prd_observacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_pieza_plano"
            columns: ["plano_id", "orden_id"]
            isOneToOne: false
            referencedRelation: "ot_planos"
            referencedColumns: ["id", "orden_id"]
          }
        ]
      }
      ot_plano_versiones: {
        Row: {
          id: string
          plano_id: string
          area_id: string
          revision: number
          nombre_archivo: string
          ruta_storage: string
          estado: string
          vigente: boolean
          observacion: string | null
          creado_por: string
          revisado_por: string | null
          revisado_en: string | null
          recibido_por: string | null
          recibido_en: string | null
          creado_en: string
          actualizado_en: string
          nota_envio: string | null
          revision_diseno: string
          revision_diseno_por: string | null
          revision_diseno_en: string | null
          observacion_diseno: string | null
        }
        Insert: {
          id: string
          plano_id: string
          area_id: string
          revision: number
          nombre_archivo: string
          ruta_storage: string
          estado?: string
          vigente?: boolean
          observacion?: string | null
          creado_por: string
          revisado_por?: string | null
          revisado_en?: string | null
          recibido_por?: string | null
          recibido_en?: string | null
          creado_en?: string
          actualizado_en?: string
          nota_envio?: string | null
          revision_diseno?: string
          revision_diseno_por?: string | null
          revision_diseno_en?: string | null
          observacion_diseno?: string | null
        }
        Update: {
          id?: string
          plano_id?: string
          area_id?: string
          revision?: number
          nombre_archivo?: string
          ruta_storage?: string
          estado?: string
          vigente?: boolean
          observacion?: string | null
          creado_por?: string
          revisado_por?: string | null
          revisado_en?: string | null
          recibido_por?: string | null
          recibido_en?: string | null
          creado_en?: string
          actualizado_en?: string
          nota_envio?: string | null
          revision_diseno?: string
          revision_diseno_por?: string | null
          revision_diseno_en?: string | null
          observacion_diseno?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ot_plano_versiones_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_plano_versiones_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_plano_versiones_plano_id_fkey"
            columns: ["plano_id"]
            isOneToOne: false
            referencedRelation: "ot_planos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_plano_versiones_recibido_por_fkey"
            columns: ["recibido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_plano_versiones_revisado_por_fkey"
            columns: ["revisado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_plano_versiones_revision_diseno_por_fkey"
            columns: ["revision_diseno_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_planos: {
        Row: {
          id: string
          orden_id: string
          orden_secuencia: number
          numero_plano: string
          nombre: string
          peso_pct: number
          fecha_entrega: string | null
          observacion: string | null
          creado_por: string | null
          creado_en: string
          actualizado_en: string
          responsable_diseno_id: string | null
          etapa_id: string | null
          integrante_diseno_id: string | null
        }
        Insert: {
          id?: string
          orden_id: string
          orden_secuencia?: number
          numero_plano: string
          nombre: string
          peso_pct?: number
          fecha_entrega?: string | null
          observacion?: string | null
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          responsable_diseno_id?: string | null
          etapa_id?: string | null
          integrante_diseno_id?: string | null
        }
        Update: {
          id?: string
          orden_id?: string
          orden_secuencia?: number
          numero_plano?: string
          nombre?: string
          peso_pct?: number
          fecha_entrega?: string | null
          observacion?: string | null
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          responsable_diseno_id?: string | null
          etapa_id?: string | null
          integrante_diseno_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_ot_plano_etapa_orden"
            columns: ["etapa_id", "orden_id"]
            isOneToOne: false
            referencedRelation: "ot_etapas"
            referencedColumns: ["id", "orden_id"]
          },
          {
            foreignKeyName: "ot_planos_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_planos_integrante_diseno_id_fkey"
            columns: ["integrante_diseno_id"]
            isOneToOne: false
            referencedRelation: "ot_equipo_diseno"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_planos_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_planos_responsable_diseno_id_fkey"
            columns: ["responsable_diseno_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_presupuestos: {
        Row: {
          id: string
          orden_id: string
          monto_pen: number | null
          motivo: string
          fijado_por: string
          fijado_en: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_id: string
          monto_pen?: number | null
          motivo: string
          fijado_por?: string
          fijado_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_id?: string
          monto_pen?: number | null
          motivo?: string
          fijado_por?: string
          fijado_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ot_presupuestos_fijado_por_fkey"
            columns: ["fijado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_presupuestos_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: true
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_repuestos: {
        Row: {
          id: string
          orden_id: string
          orden: number
          cantidad: number
          descripcion: string
          marca: string | null
          observacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_id: string
          orden?: number
          cantidad?: number
          descripcion: string
          marca?: string | null
          observacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_id?: string
          orden?: number
          cantidad?: number
          descripcion?: string
          marca?: string | null
          observacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ot_repuestos_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_salidas: {
        Row: {
          id: string
          entrega_id: string
          registrado_por: string
          constancia: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          entrega_id: string
          registrado_por: string
          constancia: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          entrega_id?: string
          registrado_por?: string
          constancia?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ot_salidas_entrega_id_fkey"
            columns: ["entrega_id"]
            isOneToOne: true
            referencedRelation: "ot_entregas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_salidas_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_solicitudes_tesoreria: {
        Row: {
          id: string
          orden_id: string
          tipo: string
          concepto: string
          monto: number | null
          moneda: string | null
          estado: string
          respuesta: string | null
          solicitado_por: string
          atendido_por: string | null
          atendido_en: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_id: string
          tipo: string
          concepto: string
          monto?: number | null
          moneda?: string | null
          estado?: string
          respuesta?: string | null
          solicitado_por?: string
          atendido_por?: string | null
          atendido_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_id?: string
          tipo?: string
          concepto?: string
          monto?: number | null
          moneda?: string | null
          estado?: string
          respuesta?: string | null
          solicitado_por?: string
          atendido_por?: string | null
          atendido_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ot_solicitudes_tesoreria_atendido_por_fkey"
            columns: ["atendido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_solicitudes_tesoreria_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_solicitudes_tesoreria_solicitado_por_fkey"
            columns: ["solicitado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_terminada_sin_etapas: {
        Row: {
          id: string
          orden_id: string
          terminada_en: string
          terminada_por: string | null
          avance: number
          nota: string | null
          deshecha_en: string | null
          deshecha_por: string | null
          deshecha_motivo: string | null
          deshecha_sola: boolean
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_id: string
          terminada_en?: string
          terminada_por?: string | null
          avance: number
          nota?: string | null
          deshecha_en?: string | null
          deshecha_por?: string | null
          deshecha_motivo?: string | null
          deshecha_sola?: boolean
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_id?: string
          terminada_en?: string
          terminada_por?: string | null
          avance?: number
          nota?: string | null
          deshecha_en?: string | null
          deshecha_por?: string | null
          deshecha_motivo?: string | null
          deshecha_sola?: boolean
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ot_terminada_sin_etapas_deshecha_por_fkey"
            columns: ["deshecha_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_terminada_sin_etapas_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_terminada_sin_etapas_terminada_por_fkey"
            columns: ["terminada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_ventas_anteriores: {
        Row: {
          id: string
          orden_id: string
          cliente_id: string | null
          cotizacion_pdf_id: string | null
          datos: Json
          creado_por: string
          creado_en: string
          actualizado_en: string
          numero_de_unidad: number | null
          la_venta_sigue: boolean
        }
        Insert: {
          id?: string
          orden_id: string
          cliente_id?: string | null
          cotizacion_pdf_id?: string | null
          datos: Json
          creado_por: string
          creado_en?: string
          actualizado_en?: string
          numero_de_unidad?: number | null
          la_venta_sigue?: boolean
        }
        Update: {
          id?: string
          orden_id?: string
          cliente_id?: string | null
          cotizacion_pdf_id?: string | null
          datos?: Json
          creado_por?: string
          creado_en?: string
          actualizado_en?: string
          numero_de_unidad?: number | null
          la_venta_sigue?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "ot_ventas_anteriores_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_ventas_anteriores_cotizacion_pdf_id_fkey"
            columns: ["cotizacion_pdf_id"]
            isOneToOne: false
            referencedRelation: "cotizaciones_pdf"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_ventas_anteriores_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_ventas_anteriores_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          }
        ]
      }
      ot_verificaciones: {
        Row: {
          id: string
          orden_id: string
          numero: number
          descripcion: string
          responsable_id: string | null
          avance_1: boolean
          avance_1_en: string | null
          avance_2: boolean
          avance_2_en: string | null
          observaciones: string | null
          creado_en: string
          actualizado_en: string
          avance_1_por: string | null
          avance_2_por: string | null
        }
        Insert: {
          id?: string
          orden_id: string
          numero: number
          descripcion: string
          responsable_id?: string | null
          avance_1?: boolean
          avance_1_en?: string | null
          avance_2?: boolean
          avance_2_en?: string | null
          observaciones?: string | null
          creado_en?: string
          actualizado_en?: string
          avance_1_por?: string | null
          avance_2_por?: string | null
        }
        Update: {
          id?: string
          orden_id?: string
          numero?: number
          descripcion?: string
          responsable_id?: string | null
          avance_1?: boolean
          avance_1_en?: string | null
          avance_2?: boolean
          avance_2_en?: string | null
          observaciones?: string | null
          creado_en?: string
          actualizado_en?: string
          avance_1_por?: string | null
          avance_2_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ot_verificaciones_avance_1_por_fkey"
            columns: ["avance_1_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_verificaciones_avance_2_por_fkey"
            columns: ["avance_2_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_verificaciones_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ot_verificaciones_responsable_id_fkey"
            columns: ["responsable_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      pagos_adquisicion: {
        Row: {
          id: string
          adquisicion_id: string
          fecha: string
          monto: number
          referencia: string
          registrado_por: string
          creado_en: string
          archivo_ruta: string | null
          archivo_mime: string | null
          archivo_tamano: number | null
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          actualizado_en: string
          pago_orden_compra_id: string | null
          monto_de_la_boleta: number | null
          nota_credito_id: string | null
        }
        Insert: {
          id?: string
          adquisicion_id: string
          fecha: string
          monto: number
          referencia: string
          registrado_por?: string
          creado_en?: string
          archivo_ruta?: string | null
          archivo_mime?: string | null
          archivo_tamano?: number | null
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          actualizado_en?: string
          pago_orden_compra_id?: string | null
          monto_de_la_boleta?: number | null
          nota_credito_id?: string | null
        }
        Update: {
          id?: string
          adquisicion_id?: string
          fecha?: string
          monto?: number
          referencia?: string
          registrado_por?: string
          creado_en?: string
          archivo_ruta?: string | null
          archivo_mime?: string | null
          archivo_tamano?: number | null
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          actualizado_en?: string
          pago_orden_compra_id?: string | null
          monto_de_la_boleta?: number | null
          nota_credito_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pagos_adquisicion_adquisicion_id_fkey"
            columns: ["adquisicion_id"]
            isOneToOne: false
            referencedRelation: "adquisiciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_adquisicion_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_adquisicion_nota_credito_id_fkey"
            columns: ["nota_credito_id"]
            isOneToOne: false
            referencedRelation: "notas_credito_compra"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_adquisicion_pago_orden_compra_id_fkey"
            columns: ["pago_orden_compra_id"]
            isOneToOne: false
            referencedRelation: "pagos_orden_compra"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_adquisicion_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      pagos_orden_compra: {
        Row: {
          id: string
          orden_compra_id: string
          fecha_pago: string
          moneda: string
          monto: number
          cancela: boolean
          cancela_sin_completar: boolean
          operacion: string | null
          comprobante_proveedor: string | null
          archivo_ruta: string | null
          archivo_mime: string | null
          archivo_tamano: number | null
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
          pagado_fuera: string | null
        }
        Insert: {
          id?: string
          orden_compra_id: string
          fecha_pago: string
          moneda: string
          monto: number
          cancela?: boolean
          cancela_sin_completar?: boolean
          operacion?: string | null
          comprobante_proveedor?: string | null
          archivo_ruta?: string | null
          archivo_mime?: string | null
          archivo_tamano?: number | null
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          pagado_fuera?: string | null
        }
        Update: {
          id?: string
          orden_compra_id?: string
          fecha_pago?: string
          moneda?: string
          monto?: number
          cancela?: boolean
          cancela_sin_completar?: boolean
          operacion?: string | null
          comprobante_proveedor?: string | null
          archivo_ruta?: string | null
          archivo_mime?: string | null
          archivo_tamano?: number | null
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          pagado_fuera?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pagos_orden_compra_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_orden_compra_orden_compra_id_fkey"
            columns: ["orden_compra_id"]
            isOneToOne: false
            referencedRelation: "ordenes_compra_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_orden_compra_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      pagos_orden_servicio: {
        Row: {
          id: string
          orden_servicio_id: string
          fecha_pago: string
          moneda: string
          monto: number
          cancela: boolean
          operacion: string | null
          comprobante_proveedor: string | null
          archivo_ruta: string
          archivo_mime: string
          archivo_tamano: number
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
          destino: string
        }
        Insert: {
          id?: string
          orden_servicio_id: string
          fecha_pago: string
          moneda: string
          monto: number
          cancela?: boolean
          operacion?: string | null
          comprobante_proveedor?: string | null
          archivo_ruta: string
          archivo_mime: string
          archivo_tamano: number
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          destino?: string
        }
        Update: {
          id?: string
          orden_servicio_id?: string
          fecha_pago?: string
          moneda?: string
          monto?: number
          cancela?: boolean
          operacion?: string | null
          comprobante_proveedor?: string | null
          archivo_ruta?: string
          archivo_mime?: string
          archivo_tamano?: number
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          destino?: string
        }
        Relationships: [
          {
            foreignKeyName: "pagos_orden_servicio_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_orden_servicio_orden_servicio_id_fkey"
            columns: ["orden_servicio_id"]
            isOneToOne: false
            referencedRelation: "ordenes_servicio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_orden_servicio_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      pagos_parte_con_boleta: {
        Row: {
          id: string
          documento_compra_id: string
          orden_compra_id: string
          fecha_pago: string
          moneda: string
          monto: number
          operacion: string | null
          archivo_ruta: string
          archivo_mime: string
          archivo_tamano: number
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          documento_compra_id: string
          orden_compra_id: string
          fecha_pago: string
          moneda: string
          monto: number
          operacion?: string | null
          archivo_ruta: string
          archivo_mime: string
          archivo_tamano: number
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          documento_compra_id?: string
          orden_compra_id?: string
          fecha_pago?: string
          moneda?: string
          monto?: number
          operacion?: string | null
          archivo_ruta?: string
          archivo_mime?: string
          archivo_tamano?: number
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "pagos_parte_con_boleta_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_parte_con_boleta_documento_compra_id_fkey"
            columns: ["documento_compra_id"]
            isOneToOne: false
            referencedRelation: "documentos_compra_material"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_parte_con_boleta_orden_compra_id_fkey"
            columns: ["orden_compra_id"]
            isOneToOne: false
            referencedRelation: "ordenes_compra_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_parte_con_boleta_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      pagos_recibo_honorarios: {
        Row: {
          id: string
          recibo_id: string
          fecha_pago: string
          monto: number
          operacion: string | null
          voucher_ruta: string
          voucher_mime: string
          voucher_tamano: number
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          recibo_id: string
          fecha_pago: string
          monto: number
          operacion?: string | null
          voucher_ruta: string
          voucher_mime: string
          voucher_tamano: number
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          recibo_id?: string
          fecha_pago?: string
          monto?: number
          operacion?: string | null
          voucher_ruta?: string
          voucher_mime?: string
          voucher_tamano?: number
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "pagos_recibo_honorarios_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_recibo_honorarios_recibo_id_fkey"
            columns: ["recibo_id"]
            isOneToOne: false
            referencedRelation: "recibos_honorarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_recibo_honorarios_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      pendientes_entre_areas: {
        Row: {
          id: string
          regla_codigo: string
          documento_tipo: string
          documento_id: string
          documento_nombre: string | null
          codigo_interno: string | null
          motivo: string
          estado: string
          avanzo_por: string
          avanzo_puesto: string
          autorizado_en: string
          debe: string
          paso: string
          permiso_que_debe: string
          esperaba_desde: string | null
          abierto_en: string | null
          cerrado_en: string | null
          cerrado_por: string | null
          cerrado_puesto: string | null
          dias_habiles_que_tardo: number | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          regla_codigo: string
          documento_tipo: string
          documento_id: string
          documento_nombre?: string | null
          codigo_interno?: string | null
          motivo: string
          estado?: string
          avanzo_por: string
          avanzo_puesto: string
          autorizado_en?: string
          debe: string
          paso: string
          permiso_que_debe: string
          esperaba_desde?: string | null
          abierto_en?: string | null
          cerrado_en?: string | null
          cerrado_por?: string | null
          cerrado_puesto?: string | null
          dias_habiles_que_tardo?: number | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          regla_codigo?: string
          documento_tipo?: string
          documento_id?: string
          documento_nombre?: string | null
          codigo_interno?: string | null
          motivo?: string
          estado?: string
          avanzo_por?: string
          avanzo_puesto?: string
          autorizado_en?: string
          debe?: string
          paso?: string
          permiso_que_debe?: string
          esperaba_desde?: string | null
          abierto_en?: string | null
          cerrado_en?: string | null
          cerrado_por?: string | null
          cerrado_puesto?: string | null
          dias_habiles_que_tardo?: number | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "pendientes_entre_areas_avanzo_por_fkey"
            columns: ["avanzo_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pendientes_entre_areas_cerrado_por_fkey"
            columns: ["cerrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pendientes_entre_areas_regla_codigo_fkey"
            columns: ["regla_codigo"]
            isOneToOne: false
            referencedRelation: "reglas_entre_areas"
            referencedColumns: ["codigo"]
          }
        ]
      }
      permisos: {
        Row: {
          codigo: string
          modulo: string
          descripcion: string
        }
        Insert: {
          codigo: string
          modulo: string
          descripcion: string
        }
        Update: {
          codigo?: string
          modulo?: string
          descripcion?: string
        }
        Relationships: []
      }
      permisos_descontados: {
        Row: {
          id: string
          permiso_id: string
          trabajador_id: string
          fecha: string
          horas: number
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          permiso_id: string
          trabajador_id: string
          fecha: string
          horas: number
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          permiso_id?: string
          trabajador_id?: string
          fecha?: string
          horas?: number
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "permisos_descontados_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "permisos_descontados_permiso_id_fkey"
            columns: ["permiso_id"]
            isOneToOne: false
            referencedRelation: "permisos_personal"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "permisos_descontados_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "permisos_descontados_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          }
        ]
      }
      permisos_personal: {
        Row: {
          id: string
          trabajador_id: string
          fecha: string
          horas: number
          motivo: string
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          trabajador_id: string
          fecha: string
          horas: number
          motivo: string
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          trabajador_id?: string
          fecha?: string
          horas?: number
          motivo?: string
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "permisos_personal_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "permisos_personal_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "permisos_personal_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          }
        ]
      }
      personas_por_confirmar: {
        Row: {
          id: string
          nombres: string
          apellidos: string
          origen: string
          area_id: string | null
          registrada_por: string
          trabajador_id: string | null
          confirmada_por: string | null
          confirmada_en: string | null
          descartada_por: string | null
          descartada_en: string | null
          motivo_descarte: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          nombres: string
          apellidos: string
          origen: string
          area_id?: string | null
          registrada_por?: string
          trabajador_id?: string | null
          confirmada_por?: string | null
          confirmada_en?: string | null
          descartada_por?: string | null
          descartada_en?: string | null
          motivo_descarte?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          nombres?: string
          apellidos?: string
          origen?: string
          area_id?: string | null
          registrada_por?: string
          trabajador_id?: string | null
          confirmada_por?: string | null
          confirmada_en?: string | null
          descartada_por?: string | null
          descartada_en?: string | null
          motivo_descarte?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "personas_por_confirmar_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personas_por_confirmar_confirmada_por_fkey"
            columns: ["confirmada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personas_por_confirmar_descartada_por_fkey"
            columns: ["descartada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personas_por_confirmar_registrada_por_fkey"
            columns: ["registrada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personas_por_confirmar_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          }
        ]
      }
      planilla_diaria_detalle: {
        Row: {
          id: string
          persona_id: string
          trabajador_id: string
          fecha: string
          concepto: string
          horas: number
          horas_tramo1: number
          horas_tramo2: number
          valor_hora: number
          recargo_tramo1: number
          recargo_tramo2: number
          monto: number
          decision_id: string | null
          creado_en: string
          actualizado_en: string
          recargo_descanso: number
        }
        Insert: {
          id?: string
          persona_id: string
          trabajador_id: string
          fecha: string
          concepto: string
          horas: number
          horas_tramo1?: number
          horas_tramo2?: number
          valor_hora: number
          recargo_tramo1?: number
          recargo_tramo2?: number
          monto: number
          decision_id?: string | null
          creado_en?: string
          actualizado_en?: string
          recargo_descanso?: number
        }
        Update: {
          id?: string
          persona_id?: string
          trabajador_id?: string
          fecha?: string
          concepto?: string
          horas?: number
          horas_tramo1?: number
          horas_tramo2?: number
          valor_hora?: number
          recargo_tramo1?: number
          recargo_tramo2?: number
          monto?: number
          decision_id?: string | null
          creado_en?: string
          actualizado_en?: string
          recargo_descanso?: number
        }
        Relationships: [
          {
            foreignKeyName: "planilla_diaria_detalle_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "horas_extras_decisiones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planilla_diaria_detalle_persona_id_fkey"
            columns: ["persona_id"]
            isOneToOne: false
            referencedRelation: "planilla_diaria_personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planilla_diaria_detalle_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          }
        ]
      }
      planilla_diaria_pagos: {
        Row: {
          id: string
          planilla_id: string
          fecha_pago: string
          operacion: string | null
          comprobante_ruta: string
          comprobante_mime: string
          comprobante_tamano: number
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          planilla_id: string
          fecha_pago: string
          operacion?: string | null
          comprobante_ruta: string
          comprobante_mime: string
          comprobante_tamano: number
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          planilla_id?: string
          fecha_pago?: string
          operacion?: string | null
          comprobante_ruta?: string
          comprobante_mime?: string
          comprobante_tamano?: number
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "planilla_diaria_pagos_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planilla_diaria_pagos_planilla_id_fkey"
            columns: ["planilla_id"]
            isOneToOne: false
            referencedRelation: "planillas_diarias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planilla_diaria_pagos_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      planilla_diaria_personas: {
        Row: {
          id: string
          planilla_id: string
          trabajador_id: string
          nombre: string
          cargo: string | null
          horas_ordinarias: number
          horas_extras: number
          monto_ordinarias: number
          monto_extras: number
          total: number
          pago_id: string | null
          boleta_ruta: string | null
          boleta_mime: string | null
          boleta_tamano: number | null
          boleta_subida_por: string | null
          boleta_subida_en: string | null
          boleta_entregada_por: string | null
          boleta_entregada_en: string | null
          creado_en: string
          actualizado_en: string
          horas_permiso: number
          monto_permiso: number
          monto_descuentos: number
          horas_descanso: number
          monto_descanso: number
        }
        Insert: {
          id?: string
          planilla_id: string
          trabajador_id: string
          nombre: string
          cargo?: string | null
          horas_ordinarias: number
          horas_extras: number
          monto_ordinarias: number
          monto_extras: number
          total: number
          pago_id?: string | null
          boleta_ruta?: string | null
          boleta_mime?: string | null
          boleta_tamano?: number | null
          boleta_subida_por?: string | null
          boleta_subida_en?: string | null
          boleta_entregada_por?: string | null
          boleta_entregada_en?: string | null
          creado_en?: string
          actualizado_en?: string
          horas_permiso?: number
          monto_permiso?: number
          monto_descuentos?: number
          horas_descanso?: number
          monto_descanso?: number
        }
        Update: {
          id?: string
          planilla_id?: string
          trabajador_id?: string
          nombre?: string
          cargo?: string | null
          horas_ordinarias?: number
          horas_extras?: number
          monto_ordinarias?: number
          monto_extras?: number
          total?: number
          pago_id?: string | null
          boleta_ruta?: string | null
          boleta_mime?: string | null
          boleta_tamano?: number | null
          boleta_subida_por?: string | null
          boleta_subida_en?: string | null
          boleta_entregada_por?: string | null
          boleta_entregada_en?: string | null
          creado_en?: string
          actualizado_en?: string
          horas_permiso?: number
          monto_permiso?: number
          monto_descuentos?: number
          horas_descanso?: number
          monto_descanso?: number
        }
        Relationships: [
          {
            foreignKeyName: "planilla_diaria_personas_boleta_entregada_por_fkey"
            columns: ["boleta_entregada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planilla_diaria_personas_boleta_subida_por_fkey"
            columns: ["boleta_subida_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planilla_diaria_personas_pago_id_fkey"
            columns: ["pago_id"]
            isOneToOne: false
            referencedRelation: "planilla_diaria_pagos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planilla_diaria_personas_planilla_id_fkey"
            columns: ["planilla_id"]
            isOneToOne: false
            referencedRelation: "planillas_diarias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planilla_diaria_personas_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          }
        ]
      }
      planilla_diaria_reglas: {
        Row: {
          id: string
          orden: number
          rige_desde: string
          recargo_descanso: number
          descanso_con_faltas: string
          mes_incompleto: string
          registrado_por: string
          registrado_en: string
        }
        Insert: {
          id?: string
          orden?: number
          rige_desde: string
          recargo_descanso: number
          descanso_con_faltas: string
          mes_incompleto: string
          registrado_por?: string
          registrado_en?: string
        }
        Update: {
          id?: string
          orden?: number
          rige_desde?: string
          recargo_descanso?: number
          descanso_con_faltas?: string
          mes_incompleto?: string
          registrado_por?: string
          registrado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "planilla_diaria_reglas_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      planilla_distribuciones: {
        Row: {
          id: string
          persona_id: string
          orden_id: string
          porcentaje: number
          registrado_por: string
          creado_en: string
        }
        Insert: {
          id?: string
          persona_id: string
          orden_id: string
          porcentaje: number
          registrado_por?: string
          creado_en?: string
        }
        Update: {
          id?: string
          persona_id?: string
          orden_id?: string
          porcentaje?: number
          registrado_por?: string
          creado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "planilla_distribuciones_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planilla_distribuciones_persona_id_fkey"
            columns: ["persona_id"]
            isOneToOne: false
            referencedRelation: "planilla_personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planilla_distribuciones_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      planilla_personas: {
        Row: {
          id: string
          planilla_id: string
          nombre: string
          documento: string | null
          monto: number
          registrado_por: string
          creado_en: string
          detalle: Json | null
          origen_hoja: string | null
          fila_origen: number | null
          importacion_id: string | null
        }
        Insert: {
          id?: string
          planilla_id: string
          nombre: string
          documento?: string | null
          monto: number
          registrado_por?: string
          creado_en?: string
          detalle?: Json | null
          origen_hoja?: string | null
          fila_origen?: number | null
          importacion_id?: string | null
        }
        Update: {
          id?: string
          planilla_id?: string
          nombre?: string
          documento?: string | null
          monto?: number
          registrado_por?: string
          creado_en?: string
          detalle?: Json | null
          origen_hoja?: string | null
          fila_origen?: number | null
          importacion_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "planilla_personas_planilla_id_fkey"
            columns: ["planilla_id"]
            isOneToOne: false
            referencedRelation: "planillas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planilla_personas_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      planillas: {
        Row: {
          id: string
          tipo: string
          periodo: string
          moneda: string
          estado: string
          observacion: string
          registrado_por: string
          cerrado_por: string | null
          cerrado_en: string | null
          creado_en: string
        }
        Insert: {
          id?: string
          tipo: string
          periodo: string
          moneda?: string
          estado?: string
          observacion?: string
          registrado_por?: string
          cerrado_por?: string | null
          cerrado_en?: string | null
          creado_en?: string
        }
        Update: {
          id?: string
          tipo?: string
          periodo?: string
          moneda?: string
          estado?: string
          observacion?: string
          registrado_por?: string
          cerrado_por?: string | null
          cerrado_en?: string | null
          creado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "planillas_cerrado_por_fkey"
            columns: ["cerrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planillas_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      planillas_diarias: {
        Row: {
          id: string
          numero: string
          fecha: string
          personas: number
          total: number
          enviada_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          numero: string
          fecha: string
          personas: number
          total: number
          enviada_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          numero?: string
          fecha?: string
          personas?: number
          total?: number
          enviada_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "planillas_diarias_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planillas_diarias_enviada_por_fkey"
            columns: ["enviada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      plantilla_ficha_accesorios: {
        Row: {
          id: string
          plantilla_id: string
          orden: number
          cantidad: number
          unidad: string
          descripcion: string
          incluye_el_accesorio: boolean
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          plantilla_id: string
          orden?: number
          cantidad?: number
          unidad?: string
          descripcion: string
          incluye_el_accesorio?: boolean
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          plantilla_id?: string
          orden?: number
          cantidad?: number
          unidad?: string
          descripcion?: string
          incluye_el_accesorio?: boolean
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "plantilla_ficha_accesorios_plantilla_id_fkey"
            columns: ["plantilla_id"]
            isOneToOne: false
            referencedRelation: "plantillas_ficha"
            referencedColumns: ["id"]
          }
        ]
      }
      plantilla_ficha_lineas: {
        Row: {
          id: string
          plantilla_id: string
          seccion: string
          orden_seccion: number
          orden_linea: number
          etiqueta: string | null
          detalle: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          plantilla_id: string
          seccion: string
          orden_seccion?: number
          orden_linea?: number
          etiqueta?: string | null
          detalle: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          plantilla_id?: string
          seccion?: string
          orden_seccion?: number
          orden_linea?: number
          etiqueta?: string | null
          detalle?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "plantilla_ficha_lineas_plantilla_id_fkey"
            columns: ["plantilla_id"]
            isOneToOne: false
            referencedRelation: "plantillas_ficha"
            referencedColumns: ["id"]
          }
        ]
      }
      plantillas_ficha: {
        Row: {
          id: string
          tipo_carroceria_id: string | null
          nombre: string
          descripcion: string | null
          activa: boolean
          creado_en: string
          actualizado_en: string
          predeterminada: boolean
          tipo_unidad: Database["public"]["Enums"]["tipo_unidad_carroceria"] | null
          capacidad_habitual: string | null
          fuentes: string[]
        }
        Insert: {
          id?: string
          tipo_carroceria_id?: string | null
          nombre: string
          descripcion?: string | null
          activa?: boolean
          creado_en?: string
          actualizado_en?: string
          predeterminada?: boolean
          tipo_unidad?: Database["public"]["Enums"]["tipo_unidad_carroceria"] | null
          capacidad_habitual?: string | null
          fuentes?: string[]
        }
        Update: {
          id?: string
          tipo_carroceria_id?: string | null
          nombre?: string
          descripcion?: string | null
          activa?: boolean
          creado_en?: string
          actualizado_en?: string
          predeterminada?: boolean
          tipo_unidad?: Database["public"]["Enums"]["tipo_unidad_carroceria"] | null
          capacidad_habitual?: string | null
          fuentes?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "plantillas_ficha_tipo_carroceria_id_fkey"
            columns: ["tipo_carroceria_id"]
            isOneToOne: false
            referencedRelation: "tipos_carroceria"
            referencedColumns: ["id"]
          }
        ]
      }
      plantillas_verificacion: {
        Row: {
          id: string
          tipo_carroceria_id: string | null
          numero: number
          descripcion: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          tipo_carroceria_id?: string | null
          numero: number
          descripcion: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          tipo_carroceria_id?: string | null
          numero?: number
          descripcion?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "plantillas_verificacion_tipo_carroceria_id_fkey"
            columns: ["tipo_carroceria_id"]
            isOneToOne: false
            referencedRelation: "tipos_carroceria"
            referencedColumns: ["id"]
          }
        ]
      }
      prestamos_entre_codigos: {
        Row: {
          id: string
          material_id: string
          cantidad: number
          codigo_dueno: string
          codigo_destino: string
          movimiento_id: string
          lineas: Json
          de_accesorios: boolean
          motivo: string
          estado: string
          requerimiento_reposicion_id: string | null
          enlazado_por: string | null
          enlazado_en: string | null
          registrado_por: string | null
          registrado_en: string
          repuesto_en: string | null
          anulado_por: string | null
          anulado_en: string | null
          anulado_motivo: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          material_id: string
          cantidad: number
          codigo_dueno: string
          codigo_destino: string
          movimiento_id: string
          lineas?: Json
          de_accesorios: boolean
          motivo: string
          estado?: string
          requerimiento_reposicion_id?: string | null
          enlazado_por?: string | null
          enlazado_en?: string | null
          registrado_por?: string | null
          registrado_en?: string
          repuesto_en?: string | null
          anulado_por?: string | null
          anulado_en?: string | null
          anulado_motivo?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          material_id?: string
          cantidad?: number
          codigo_dueno?: string
          codigo_destino?: string
          movimiento_id?: string
          lineas?: Json
          de_accesorios?: boolean
          motivo?: string
          estado?: string
          requerimiento_reposicion_id?: string | null
          enlazado_por?: string | null
          enlazado_en?: string | null
          registrado_por?: string | null
          registrado_en?: string
          repuesto_en?: string | null
          anulado_por?: string | null
          anulado_en?: string | null
          anulado_motivo?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "prestamos_entre_codigos_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prestamos_entre_codigos_enlazado_por_fkey"
            columns: ["enlazado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prestamos_entre_codigos_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prestamos_entre_codigos_movimiento_id_fkey"
            columns: ["movimiento_id"]
            isOneToOne: false
            referencedRelation: "movimientos_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prestamos_entre_codigos_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prestamos_entre_codigos_requerimiento_reposicion_id_fkey"
            columns: ["requerimiento_reposicion_id"]
            isOneToOne: false
            referencedRelation: "requerimientos"
            referencedColumns: ["id"]
          }
        ]
      }
      programacion_recojo: {
        Row: {
          id: string
          orden_compra_id: string
          posicion: number | null
          peso_kg: number
          programado_por: string
          programado_en: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_compra_id: string
          posicion?: number | null
          peso_kg: number
          programado_por?: string
          programado_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_compra_id?: string
          posicion?: number | null
          peso_kg?: number
          programado_por?: string
          programado_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "programacion_recojo_orden_compra_id_fkey"
            columns: ["orden_compra_id"]
            isOneToOne: true
            referencedRelation: "ordenes_compra_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programacion_recojo_programado_por_fkey"
            columns: ["programado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      proveedor_cuentas: {
        Row: {
          id: string
          proveedor_id: string
          banco: string
          numero_cuenta: string
          titular: string
          moneda: string
          activo: boolean
          creado_por: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          proveedor_id: string
          banco: string
          numero_cuenta: string
          titular: string
          moneda?: string
          activo?: boolean
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          proveedor_id?: string
          banco?: string
          numero_cuenta?: string
          titular?: string
          moneda?: string
          activo?: boolean
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "proveedor_cuentas_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proveedor_cuentas_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          }
        ]
      }
      proveedores: {
        Row: {
          id: string
          tipo_documento: Database["public"]["Enums"]["tipo_documento_cliente"]
          numero_documento: string
          razon_social: string
          nombre_comercial: string | null
          rubro: string | null
          contacto: string | null
          telefono: string | null
          correo: string | null
          direccion: string | null
          condicion_pago: string
          dias_credito: number
          observaciones: string | null
          activo: boolean
          creado_por: string | null
          creado_en: string
          actualizado_en: string
          direccion_recojo: string | null
          de_administracion: boolean
          de_logistica: boolean
        }
        Insert: {
          id?: string
          tipo_documento?: Database["public"]["Enums"]["tipo_documento_cliente"]
          numero_documento: string
          razon_social: string
          nombre_comercial?: string | null
          rubro?: string | null
          contacto?: string | null
          telefono?: string | null
          correo?: string | null
          direccion?: string | null
          condicion_pago?: string
          dias_credito?: number
          observaciones?: string | null
          activo?: boolean
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          direccion_recojo?: string | null
          de_administracion?: boolean
          de_logistica?: boolean
        }
        Update: {
          id?: string
          tipo_documento?: Database["public"]["Enums"]["tipo_documento_cliente"]
          numero_documento?: string
          razon_social?: string
          nombre_comercial?: string | null
          rubro?: string | null
          contacto?: string | null
          telefono?: string | null
          correo?: string | null
          direccion?: string | null
          condicion_pago?: string
          dias_credito?: number
          observaciones?: string | null
          activo?: boolean
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          direccion_recojo?: string | null
          de_administracion?: boolean
          de_logistica?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "proveedores_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      pruebas_cuentas: {
        Row: {
          usuario_id: string
          motivo: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          usuario_id: string
          motivo: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          usuario_id?: string
          motivo?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "pruebas_cuentas_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: true
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      pruebas_filas: {
        Row: {
          orden: number
          lote_id: string
          tabla: string
          fila_id: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          orden?: number
          lote_id: string
          tabla: string
          fila_id: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          orden?: number
          lote_id?: string
          tabla?: string
          fila_id?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "pruebas_filas_lote_id_fkey"
            columns: ["lote_id"]
            isOneToOne: false
            referencedRelation: "pruebas_lotes"
            referencedColumns: ["id"]
          }
        ]
      }
      pruebas_lotes: {
        Row: {
          id: string
          motivo: string
          cuentas: string[]
          abierto_en: string
          limpiado_en: string | null
          filas_borradas: number | null
          archivos_pendientes: Json | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          motivo: string
          cuentas?: string[]
          abierto_en?: string
          limpiado_en?: string | null
          filas_borradas?: number | null
          archivos_pendientes?: Json | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          motivo?: string
          cuentas?: string[]
          abierto_en?: string
          limpiado_en?: string | null
          filas_borradas?: number | null
          archivos_pendientes?: Json | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: []
      }
      recepcion_documentos_compra: {
        Row: {
          id: string
          orden_compra_id: string | null
          orden_servicio_id: string | null
          factura_numero: string | null
          factura_recibida_en: string | null
          factura_recibida_por: string | null
          guia_numero: string | null
          guia_recibida_en: string | null
          guia_recibida_por: string | null
          observacion: string | null
          actualizado_por: string | null
          creado_en: string
          actualizado_en: string
          facturas: string[]
          sin_comprobante_en: string | null
          sin_comprobante_por: string | null
          llegada: string | null
        }
        Insert: {
          id?: string
          orden_compra_id?: string | null
          orden_servicio_id?: string | null
          factura_numero?: string | null
          factura_recibida_en?: string | null
          factura_recibida_por?: string | null
          guia_numero?: string | null
          guia_recibida_en?: string | null
          guia_recibida_por?: string | null
          observacion?: string | null
          actualizado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          facturas?: string[]
          sin_comprobante_en?: string | null
          sin_comprobante_por?: string | null
          llegada?: string | null
        }
        Update: {
          id?: string
          orden_compra_id?: string | null
          orden_servicio_id?: string | null
          factura_numero?: string | null
          factura_recibida_en?: string | null
          factura_recibida_por?: string | null
          guia_numero?: string | null
          guia_recibida_en?: string | null
          guia_recibida_por?: string | null
          observacion?: string | null
          actualizado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          facturas?: string[]
          sin_comprobante_en?: string | null
          sin_comprobante_por?: string | null
          llegada?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recepcion_documentos_compra_actualizado_por_fkey"
            columns: ["actualizado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recepcion_documentos_compra_factura_recibida_por_fkey"
            columns: ["factura_recibida_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recepcion_documentos_compra_guia_recibida_por_fkey"
            columns: ["guia_recibida_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recepcion_documentos_compra_orden_compra_id_fkey"
            columns: ["orden_compra_id"]
            isOneToOne: true
            referencedRelation: "ordenes_compra_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recepcion_documentos_compra_orden_servicio_id_fkey"
            columns: ["orden_servicio_id"]
            isOneToOne: true
            referencedRelation: "ordenes_servicio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recepcion_documentos_compra_sin_comprobante_por_fkey"
            columns: ["sin_comprobante_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      recibos_honorarios: {
        Row: {
          id: string
          subcontrato_id: string
          subcontratista_id: string
          numero: string
          fecha_emision: string
          concepto: string | null
          moneda: string
          monto_bruto: number
          retencion_porcentaje: number
          retencion_monto: number | null
          monto_neto: number | null
          archivo_ruta: string
          archivo_mime: string
          archivo_tamano: number
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          subcontrato_id: string
          subcontratista_id: string
          numero: string
          fecha_emision: string
          concepto?: string | null
          moneda: string
          monto_bruto: number
          retencion_porcentaje?: number
          archivo_ruta: string
          archivo_mime: string
          archivo_tamano: number
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          subcontrato_id?: string
          subcontratista_id?: string
          numero?: string
          fecha_emision?: string
          concepto?: string | null
          moneda?: string
          monto_bruto?: number
          retencion_porcentaje?: number
          archivo_ruta?: string
          archivo_mime?: string
          archivo_tamano?: number
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "recibos_honorarios_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibos_honorarios_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibos_honorarios_subcontratista_id_fkey"
            columns: ["subcontratista_id"]
            isOneToOne: false
            referencedRelation: "subcontratistas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibos_honorarios_subcontrato_id_fkey"
            columns: ["subcontrato_id"]
            isOneToOne: false
            referencedRelation: "subcontratos"
            referencedColumns: ["id"]
          }
        ]
      }
      recojo_fotos: {
        Row: {
          id: string
          orden_compra_id: string
          orden: number
          ruta: string
          mime_type: string
          tamano_bytes: number
          subida_por: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_compra_id: string
          orden: number
          ruta: string
          mime_type: string
          tamano_bytes: number
          subida_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_compra_id?: string
          orden?: number
          ruta?: string
          mime_type?: string
          tamano_bytes?: number
          subida_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "recojo_fotos_orden_compra_id_fkey"
            columns: ["orden_compra_id"]
            isOneToOne: false
            referencedRelation: "ordenes_compra_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recojo_fotos_subida_por_fkey"
            columns: ["subida_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      recojos_no_logrados: {
        Row: {
          id: string
          orden_compra_id: string
          motivo: string
          salio_en: string | null
          programado_en: string | null
          registrado_por: string
          registrado_en: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id: string
          orden_compra_id: string
          motivo: string
          salio_en?: string | null
          programado_en?: string | null
          registrado_por?: string
          registrado_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_compra_id?: string
          motivo?: string
          salio_en?: string | null
          programado_en?: string | null
          registrado_por?: string
          registrado_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "recojos_no_logrados_orden_compra_id_fkey"
            columns: ["orden_compra_id"]
            isOneToOne: false
            referencedRelation: "ordenes_compra_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recojos_no_logrados_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      reembolsos_nota_credito: {
        Row: {
          id: string
          nota_credito_id: string
          fecha: string
          moneda: string
          monto: number
          operacion: string | null
          archivo_ruta: string
          archivo_mime: string
          archivo_tamano: number
          registrado_por: string
          creado_en: string
          actualizado_en: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
        }
        Insert: {
          id?: string
          nota_credito_id: string
          fecha: string
          moneda: string
          monto: number
          operacion?: string | null
          archivo_ruta: string
          archivo_mime: string
          archivo_tamano: number
          registrado_por?: string
          creado_en?: string
          actualizado_en?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
        }
        Update: {
          id?: string
          nota_credito_id?: string
          fecha?: string
          moneda?: string
          monto?: number
          operacion?: string | null
          archivo_ruta?: string
          archivo_mime?: string
          archivo_tamano?: number
          registrado_por?: string
          creado_en?: string
          actualizado_en?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reembolsos_nota_credito_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reembolsos_nota_credito_nota_credito_id_fkey"
            columns: ["nota_credito_id"]
            isOneToOne: false
            referencedRelation: "notas_credito_compra"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reembolsos_nota_credito_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      registro_vehiculo_fichas: {
        Row: {
          id: string
          registro_id: string
          marca: string
          conductor_ingreso: string
          dni_ingreso: string
          fecha_ingreso: string | null
          combustible_ingreso: string
          conductor_salida: string
          dni_salida: string
          fecha_salida: string | null
          combustible_salida: string
          adicionales: string
          trabajos: string
          observacion_ingreso: string
          observacion_salida: string
          items: Json
          ingreso_cerrado_en: string | null
          salida_cerrada_en: string | null
          escaneo_ruta: string | null
          escaneo_nombre: string | null
          registrado_por: string
          actualizado_por: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          registro_id: string
          marca?: string
          conductor_ingreso?: string
          dni_ingreso?: string
          fecha_ingreso?: string | null
          combustible_ingreso?: string
          conductor_salida?: string
          dni_salida?: string
          fecha_salida?: string | null
          combustible_salida?: string
          adicionales?: string
          trabajos?: string
          observacion_ingreso?: string
          observacion_salida?: string
          items?: Json
          ingreso_cerrado_en?: string | null
          salida_cerrada_en?: string | null
          escaneo_ruta?: string | null
          escaneo_nombre?: string | null
          registrado_por?: string
          actualizado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          registro_id?: string
          marca?: string
          conductor_ingreso?: string
          dni_ingreso?: string
          fecha_ingreso?: string | null
          combustible_ingreso?: string
          conductor_salida?: string
          dni_salida?: string
          fecha_salida?: string | null
          combustible_salida?: string
          adicionales?: string
          trabajos?: string
          observacion_ingreso?: string
          observacion_salida?: string
          items?: Json
          ingreso_cerrado_en?: string | null
          salida_cerrada_en?: string | null
          escaneo_ruta?: string | null
          escaneo_nombre?: string | null
          registrado_por?: string
          actualizado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "registro_vehiculo_fichas_actualizado_por_fkey"
            columns: ["actualizado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registro_vehiculo_fichas_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registro_vehiculo_fichas_registro_id_fkey"
            columns: ["registro_id"]
            isOneToOne: true
            referencedRelation: "registro_vehiculos"
            referencedColumns: ["id"]
          }
        ]
      }
      registro_vehiculo_fotos: {
        Row: {
          id: string
          registro_id: string
          momento: string
          orden: number
          ruta: string
          mime_type: string
          tamano_bytes: number
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          registro_id: string
          momento: string
          orden: number
          ruta: string
          mime_type: string
          tamano_bytes: number
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          registro_id?: string
          momento?: string
          orden?: number
          ruta?: string
          mime_type?: string
          tamano_bytes?: number
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "registro_vehiculo_fotos_registro_id_fkey"
            columns: ["registro_id"]
            isOneToOne: false
            referencedRelation: "registro_vehiculos"
            referencedColumns: ["id"]
          }
        ]
      }
      registro_vehiculo_revisiones: {
        Row: {
          id: string
          registro_id: string
          concepto: string
          estado: string
          respuesta: string | null
          solicitado_por: string
          atendido_por: string | null
          atendido_en: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          registro_id: string
          concepto: string
          estado?: string
          respuesta?: string | null
          solicitado_por?: string
          atendido_por?: string | null
          atendido_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          registro_id?: string
          concepto?: string
          estado?: string
          respuesta?: string | null
          solicitado_por?: string
          atendido_por?: string | null
          atendido_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "registro_vehiculo_revisiones_atendido_por_fkey"
            columns: ["atendido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registro_vehiculo_revisiones_registro_id_fkey"
            columns: ["registro_id"]
            isOneToOne: false
            referencedRelation: "registro_vehiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registro_vehiculo_revisiones_solicitado_por_fkey"
            columns: ["solicitado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      registro_vehiculos: {
        Row: {
          id: string
          placa: string | null
          chasis: string | null
          codigo_interno: string | null
          unidad: string
          empresa: string
          motivo: string
          ingreso_en: string
          observacion_ingreso: string | null
          ingreso_por: string
          salida_en: string | null
          observacion_salida: string | null
          salida_por: string | null
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
          unidad_id: string | null
          orden_id: string | null
          sale_al_arenado: boolean
          ot_por_enlazar: boolean
          enlazado_en: string | null
          enlazado_por: string | null
        }
        Insert: {
          id?: string
          placa?: string | null
          chasis?: string | null
          codigo_interno?: string | null
          unidad: string
          empresa: string
          motivo: string
          ingreso_en: string
          observacion_ingreso?: string | null
          ingreso_por?: string
          salida_en?: string | null
          observacion_salida?: string | null
          salida_por?: string | null
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          unidad_id?: string | null
          orden_id?: string | null
          sale_al_arenado?: boolean
          ot_por_enlazar?: boolean
          enlazado_en?: string | null
          enlazado_por?: string | null
        }
        Update: {
          id?: string
          placa?: string | null
          chasis?: string | null
          codigo_interno?: string | null
          unidad?: string
          empresa?: string
          motivo?: string
          ingreso_en?: string
          observacion_ingreso?: string | null
          ingreso_por?: string
          salida_en?: string | null
          observacion_salida?: string | null
          salida_por?: string | null
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          unidad_id?: string | null
          orden_id?: string | null
          sale_al_arenado?: boolean
          ot_por_enlazar?: boolean
          enlazado_en?: string | null
          enlazado_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "registro_vehiculos_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registro_vehiculos_enlazado_por_fkey"
            columns: ["enlazado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registro_vehiculos_ingreso_por_fkey"
            columns: ["ingreso_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registro_vehiculos_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registro_vehiculos_salida_por_fkey"
            columns: ["salida_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registro_vehiculos_unidad_id_fkey"
            columns: ["unidad_id"]
            isOneToOne: false
            referencedRelation: "unidades"
            referencedColumns: ["id"]
          }
        ]
      }
      regla_aprobacion_compras: {
        Row: {
          id: string
          unica: boolean
          activa: boolean
          monto_desde: number
          rol_aprobador_id: string
          actualizado_por: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          unica?: boolean
          activa?: boolean
          monto_desde?: number
          rol_aprobador_id: string
          actualizado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          unica?: boolean
          activa?: boolean
          monto_desde?: number
          rol_aprobador_id?: string
          actualizado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "regla_aprobacion_compras_actualizado_por_fkey"
            columns: ["actualizado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "regla_aprobacion_compras_rol_aprobador_id_fkey"
            columns: ["rol_aprobador_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          }
        ]
      }
      reglas_entre_areas: {
        Row: {
          id: string
          codigo: string
          numero: number
          grupo: string
          nombre: string
          espera: string
          debe: string
          que_dice: string
          modo: string
          dias_de_espera: number | null
          modo_aprobado: string
          dias_aprobados: number | null
          que_pasara: string
          entrega: number | null
          gobernada: boolean
          pide_motivo: boolean
          permiso_que_debe: string | null
          paso: string | null
          documento_tipo: string | null
          documento_tabla: string | null
          permiso_que_espera: string | null
          funcion_que_ve: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          codigo: string
          numero: number
          grupo: string
          nombre: string
          espera: string
          debe: string
          que_dice: string
          modo?: string
          dias_de_espera?: number | null
          modo_aprobado: string
          dias_aprobados?: number | null
          que_pasara: string
          entrega?: number | null
          gobernada?: boolean
          pide_motivo?: boolean
          permiso_que_debe?: string | null
          paso?: string | null
          documento_tipo?: string | null
          documento_tabla?: string | null
          permiso_que_espera?: string | null
          funcion_que_ve?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          codigo?: string
          numero?: number
          grupo?: string
          nombre?: string
          espera?: string
          debe?: string
          que_dice?: string
          modo?: string
          dias_de_espera?: number | null
          modo_aprobado?: string
          dias_aprobados?: number | null
          que_pasara?: string
          entrega?: number | null
          gobernada?: boolean
          pide_motivo?: boolean
          permiso_que_debe?: string | null
          paso?: string | null
          documento_tipo?: string | null
          documento_tabla?: string | null
          permiso_que_espera?: string | null
          funcion_que_ve?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "reglas_entre_areas_permiso_que_debe_fkey"
            columns: ["permiso_que_debe"]
            isOneToOne: false
            referencedRelation: "permisos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "reglas_entre_areas_permiso_que_espera_fkey"
            columns: ["permiso_que_espera"]
            isOneToOne: false
            referencedRelation: "permisos"
            referencedColumns: ["codigo"]
          }
        ]
      }
      reglas_entre_areas_cambios: {
        Row: {
          id: string
          regla_codigo: string
          modo_antes: string
          dias_antes: number | null
          modo_despues: string
          dias_despues: number | null
          motivo: string
          cambiado_por: string | null
          cambiado_puesto: string | null
          cambiado_en: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          regla_codigo: string
          modo_antes: string
          dias_antes?: number | null
          modo_despues: string
          dias_despues?: number | null
          motivo: string
          cambiado_por?: string | null
          cambiado_puesto?: string | null
          cambiado_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          regla_codigo?: string
          modo_antes?: string
          dias_antes?: number | null
          modo_despues?: string
          dias_despues?: number | null
          motivo?: string
          cambiado_por?: string | null
          cambiado_puesto?: string | null
          cambiado_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "reglas_entre_areas_cambios_cambiado_por_fkey"
            columns: ["cambiado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reglas_entre_areas_cambios_regla_codigo_fkey"
            columns: ["regla_codigo"]
            isOneToOne: false
            referencedRelation: "reglas_entre_areas"
            referencedColumns: ["codigo"]
          }
        ]
      }
      reporte_diario_fotos: {
        Row: {
          id: string
          reporte_id: string
          orden: number
          ruta: string
          mime_type: string
          tamano_bytes: number
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          reporte_id: string
          orden: number
          ruta: string
          mime_type: string
          tamano_bytes: number
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          reporte_id?: string
          orden?: number
          ruta?: string
          mime_type?: string
          tamano_bytes?: number
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "reporte_diario_fotos_reporte_id_fkey"
            columns: ["reporte_id"]
            isOneToOne: false
            referencedRelation: "reportes_diarios"
            referencedColumns: ["id"]
          }
        ]
      }
      reporte_diario_personal: {
        Row: {
          id: string
          reporte_id: string
          trabajo_id: string | null
          trabajador_id: string
          nombre: string
          cargo: string | null
          fecha: string
          horas: number
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          reporte_id: string
          trabajo_id?: string | null
          trabajador_id: string
          nombre: string
          cargo?: string | null
          fecha: string
          horas: number
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          reporte_id?: string
          trabajo_id?: string | null
          trabajador_id?: string
          nombre?: string
          cargo?: string | null
          fecha?: string
          horas?: number
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "reporte_diario_personal_reporte_id_fkey"
            columns: ["reporte_id"]
            isOneToOne: false
            referencedRelation: "reportes_diarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reporte_diario_personal_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reporte_diario_personal_trabajo_id_fkey"
            columns: ["trabajo_id"]
            isOneToOne: false
            referencedRelation: "reporte_diario_trabajos"
            referencedColumns: ["id"]
          }
        ]
      }
      reporte_diario_planes: {
        Row: {
          id: string
          reporte_id: string
          plan: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          reporte_id: string
          plan: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          reporte_id?: string
          plan?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "reporte_diario_planes_reporte_id_fkey"
            columns: ["reporte_id"]
            isOneToOne: true
            referencedRelation: "reportes_diarios"
            referencedColumns: ["id"]
          }
        ]
      }
      reporte_diario_por_confirmar: {
        Row: {
          id: string
          reporte_id: string
          trabajo_id: string | null
          persona_id: string
          nombre: string
          fecha: string
          horas: number
          labor: string | null
          linea_id: string | null
          sin_pasar: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          reporte_id: string
          trabajo_id?: string | null
          persona_id: string
          nombre: string
          fecha: string
          horas: number
          labor?: string | null
          linea_id?: string | null
          sin_pasar?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          reporte_id?: string
          trabajo_id?: string | null
          persona_id?: string
          nombre?: string
          fecha?: string
          horas?: number
          labor?: string | null
          linea_id?: string | null
          sin_pasar?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "reporte_diario_por_confirmar_linea_id_fkey"
            columns: ["linea_id"]
            isOneToOne: false
            referencedRelation: "reporte_diario_personal"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reporte_diario_por_confirmar_persona_id_fkey"
            columns: ["persona_id"]
            isOneToOne: false
            referencedRelation: "personas_por_confirmar"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reporte_diario_por_confirmar_reporte_id_fkey"
            columns: ["reporte_id"]
            isOneToOne: false
            referencedRelation: "reportes_diarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reporte_diario_por_confirmar_trabajo_id_fkey"
            columns: ["trabajo_id"]
            isOneToOne: false
            referencedRelation: "reporte_diario_trabajos"
            referencedColumns: ["id"]
          }
        ]
      }
      reporte_diario_trabajos: {
        Row: {
          id: string
          reporte_id: string
          orden: number
          descripcion: string
          avance: number
          creado_en: string
          actualizado_en: string
          actividad_id: string | null
        }
        Insert: {
          id?: string
          reporte_id: string
          orden: number
          descripcion: string
          avance: number
          creado_en?: string
          actualizado_en?: string
          actividad_id?: string | null
        }
        Update: {
          id?: string
          reporte_id?: string
          orden?: number
          descripcion?: string
          avance?: number
          creado_en?: string
          actualizado_en?: string
          actividad_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reporte_diario_trabajos_actividad_id_fkey"
            columns: ["actividad_id"]
            isOneToOne: false
            referencedRelation: "codigo_actividades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reporte_diario_trabajos_reporte_id_fkey"
            columns: ["reporte_id"]
            isOneToOne: false
            referencedRelation: "reportes_diarios"
            referencedColumns: ["id"]
          }
        ]
      }
      reportes_diarios: {
        Row: {
          id: string
          fecha: string
          codigo_interno: string
          asunto: string
          descripcion: string
          personal_general: boolean
          area_id: string | null
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
          visto_gerencia_por: string | null
          visto_gerencia_en: string | null
          visto_rrhh_por: string | null
          visto_rrhh_en: string | null
          observado_por: string | null
          observado_en: string | null
          observacion_area: string | null
          observacion: string | null
          reemplaza_a: string | null
          ubicado_en: string | null
        }
        Insert: {
          id?: string
          fecha: string
          codigo_interno: string
          asunto: string
          descripcion: string
          personal_general?: boolean
          area_id?: string | null
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          visto_gerencia_por?: string | null
          visto_gerencia_en?: string | null
          visto_rrhh_por?: string | null
          visto_rrhh_en?: string | null
          observado_por?: string | null
          observado_en?: string | null
          observacion_area?: string | null
          observacion?: string | null
          reemplaza_a?: string | null
          ubicado_en?: string | null
        }
        Update: {
          id?: string
          fecha?: string
          codigo_interno?: string
          asunto?: string
          descripcion?: string
          personal_general?: boolean
          area_id?: string | null
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          visto_gerencia_por?: string | null
          visto_gerencia_en?: string | null
          visto_rrhh_por?: string | null
          visto_rrhh_en?: string | null
          observado_por?: string | null
          observado_en?: string | null
          observacion_area?: string | null
          observacion?: string | null
          reemplaza_a?: string | null
          ubicado_en?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reportes_diarios_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reportes_diarios_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reportes_diarios_observado_por_fkey"
            columns: ["observado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reportes_diarios_reemplaza_a_fkey"
            columns: ["reemplaza_a"]
            isOneToOne: false
            referencedRelation: "reportes_diarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reportes_diarios_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reportes_diarios_visto_gerencia_por_fkey"
            columns: ["visto_gerencia_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reportes_diarios_visto_rrhh_por_fkey"
            columns: ["visto_rrhh_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      requerimiento_lineas: {
        Row: {
          id: string
          requerimiento_id: string
          item: number
          descripcion: string
          cantidad: number
          unidad_medida_id: string
          categoria_id: string
          creado_en: string
          actualizado_en: string
          orden_compra_id: string | null
          atendida_en: string | null
          atendida_por: string | null
          cantidad_en_stock: number | null
          stock_revisado_en: string | null
          stock_revisado_por: string | null
          material_id: string | null
          material_nuevo: boolean
          orden_compra_detalle_id: string | null
          sin_salida_al_entregar: number | null
          recompra_de: string | null
          recompra_por: string | null
          cantidad_desde: string | null
          no_llego_con: string | null
          recomprado: number
          devuelto_sin_reponer: number
          sin_llegar: number
          va_aparte_de: string | null
        }
        Insert: {
          id?: string
          requerimiento_id: string
          item: number
          descripcion: string
          cantidad: number
          unidad_medida_id: string
          categoria_id: string
          creado_en?: string
          actualizado_en?: string
          orden_compra_id?: string | null
          atendida_en?: string | null
          atendida_por?: string | null
          cantidad_en_stock?: number | null
          stock_revisado_en?: string | null
          stock_revisado_por?: string | null
          material_id?: string | null
          material_nuevo?: boolean
          orden_compra_detalle_id?: string | null
          sin_salida_al_entregar?: number | null
          recompra_de?: string | null
          recompra_por?: string | null
          cantidad_desde?: string | null
          no_llego_con?: string | null
          recomprado?: number
          devuelto_sin_reponer?: number
          sin_llegar?: number
          va_aparte_de?: string | null
        }
        Update: {
          id?: string
          requerimiento_id?: string
          item?: number
          descripcion?: string
          cantidad?: number
          unidad_medida_id?: string
          categoria_id?: string
          creado_en?: string
          actualizado_en?: string
          orden_compra_id?: string | null
          atendida_en?: string | null
          atendida_por?: string | null
          cantidad_en_stock?: number | null
          stock_revisado_en?: string | null
          stock_revisado_por?: string | null
          material_id?: string | null
          material_nuevo?: boolean
          orden_compra_detalle_id?: string | null
          sin_salida_al_entregar?: number | null
          recompra_de?: string | null
          recompra_por?: string | null
          cantidad_desde?: string | null
          no_llego_con?: string | null
          recomprado?: number
          devuelto_sin_reponer?: number
          sin_llegar?: number
          va_aparte_de?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "requerimiento_lineas_atendida_por_fkey"
            columns: ["atendida_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimiento_lineas_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "categorias_material"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimiento_lineas_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimiento_lineas_orden_compra_detalle_id_fkey"
            columns: ["orden_compra_detalle_id"]
            isOneToOne: false
            referencedRelation: "orden_compra_material_detalles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimiento_lineas_orden_compra_id_fkey"
            columns: ["orden_compra_id"]
            isOneToOne: false
            referencedRelation: "ordenes_compra_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimiento_lineas_recompra_de_fkey"
            columns: ["recompra_de"]
            isOneToOne: false
            referencedRelation: "requerimiento_lineas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimiento_lineas_recompra_por_fkey"
            columns: ["recompra_por"]
            isOneToOne: false
            referencedRelation: "movimientos_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimiento_lineas_requerimiento_id_fkey"
            columns: ["requerimiento_id"]
            isOneToOne: false
            referencedRelation: "requerimientos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimiento_lineas_stock_revisado_por_fkey"
            columns: ["stock_revisado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimiento_lineas_unidad_medida_id_fkey"
            columns: ["unidad_medida_id"]
            isOneToOne: false
            referencedRelation: "unidades_medida"
            referencedColumns: ["id"]
          }
        ]
      }
      requerimiento_material_detalles: {
        Row: {
          id: string
          requerimiento_id: string
          ot_material_id: string
          cantidad_solicitada: number
          creado_en: string
          actualizado_en: string
          aprobacion_diseno: string
          aprobado_por: string | null
          aprobado_en: string | null
          decision_almacen: string
          revisado_por: string | null
          revisado_en: string | null
          cantidad_stock: number | null
        }
        Insert: {
          id?: string
          requerimiento_id: string
          ot_material_id: string
          cantidad_solicitada: number
          creado_en?: string
          actualizado_en?: string
          aprobacion_diseno?: string
          aprobado_por?: string | null
          aprobado_en?: string | null
          decision_almacen?: string
          revisado_por?: string | null
          revisado_en?: string | null
          cantidad_stock?: number | null
        }
        Update: {
          id?: string
          requerimiento_id?: string
          ot_material_id?: string
          cantidad_solicitada?: number
          creado_en?: string
          actualizado_en?: string
          aprobacion_diseno?: string
          aprobado_por?: string | null
          aprobado_en?: string | null
          decision_almacen?: string
          revisado_por?: string | null
          revisado_en?: string | null
          cantidad_stock?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "requerimiento_material_detalles_aprobado_por_fkey"
            columns: ["aprobado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimiento_material_detalles_ot_material_id_fkey"
            columns: ["ot_material_id"]
            isOneToOne: true
            referencedRelation: "ot_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimiento_material_detalles_requerimiento_id_fkey"
            columns: ["requerimiento_id"]
            isOneToOne: false
            referencedRelation: "requerimientos_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimiento_material_detalles_revisado_por_fkey"
            columns: ["revisado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      requerimiento_sustentos: {
        Row: {
          id: string
          requerimiento_linea_id: string
          material_id: string | null
          cantidad: number
          exceso: number
          metrado: number | null
          sustento: string
          sustentado_por: string
          sustentado_en: string
          decision: string | null
          nota_decision: string | null
          decidido_por: string | null
          decidido_en: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          requerimiento_linea_id: string
          material_id?: string | null
          cantidad: number
          exceso: number
          metrado?: number | null
          sustento: string
          sustentado_por?: string
          sustentado_en?: string
          decision?: string | null
          nota_decision?: string | null
          decidido_por?: string | null
          decidido_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          requerimiento_linea_id?: string
          material_id?: string | null
          cantidad?: number
          exceso?: number
          metrado?: number | null
          sustento?: string
          sustentado_por?: string
          sustentado_en?: string
          decision?: string | null
          nota_decision?: string | null
          decidido_por?: string | null
          decidido_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "requerimiento_sustentos_decidido_por_fkey"
            columns: ["decidido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimiento_sustentos_linea_fkey"
            columns: ["requerimiento_linea_id"]
            isOneToOne: false
            referencedRelation: "requerimiento_lineas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimiento_sustentos_material_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimiento_sustentos_sustentado_por_fkey"
            columns: ["sustentado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      requerimientos: {
        Row: {
          id: string
          numero: string
          area_id: string
          codigo_interno: string
          justificacion: string
          fecha_requerida: string | null
          estado: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_por: string
          creado_en: string
          actualizado_en: string
          revision_stock_en: string | null
          revision_stock_por: string | null
          nota_almacen: string | null
          en_atencion_en: string | null
          en_atencion_por: string | null
          nota_logistica: string | null
          listo_en_almacen_en: string | null
          listo_en_almacen_por: string | null
          entregado_en: string | null
          entregado_por: string | null
          nota_entrega: string | null
          tipo: string
          faltante_al_entregar: string | null
          motivo_del_faltante: string | null
          con_metrado: boolean
          codigo_desde: string | null
          para_el_area: boolean
          validado_en: string | null
          validado_por: string | null
          nota_validacion: string | null
        }
        Insert: {
          id?: string
          numero: string
          area_id: string
          codigo_interno: string
          justificacion: string
          fecha_requerida?: string | null
          estado?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_por?: string
          creado_en?: string
          actualizado_en?: string
          revision_stock_en?: string | null
          revision_stock_por?: string | null
          nota_almacen?: string | null
          en_atencion_en?: string | null
          en_atencion_por?: string | null
          nota_logistica?: string | null
          listo_en_almacen_en?: string | null
          listo_en_almacen_por?: string | null
          entregado_en?: string | null
          entregado_por?: string | null
          nota_entrega?: string | null
          tipo?: string
          faltante_al_entregar?: string | null
          motivo_del_faltante?: string | null
          con_metrado?: boolean
          codigo_desde?: string | null
          para_el_area?: boolean
          validado_en?: string | null
          validado_por?: string | null
          nota_validacion?: string | null
        }
        Update: {
          id?: string
          numero?: string
          area_id?: string
          codigo_interno?: string
          justificacion?: string
          fecha_requerida?: string | null
          estado?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_por?: string
          creado_en?: string
          actualizado_en?: string
          revision_stock_en?: string | null
          revision_stock_por?: string | null
          nota_almacen?: string | null
          en_atencion_en?: string | null
          en_atencion_por?: string | null
          nota_logistica?: string | null
          listo_en_almacen_en?: string | null
          listo_en_almacen_por?: string | null
          entregado_en?: string | null
          entregado_por?: string | null
          nota_entrega?: string | null
          tipo?: string
          faltante_al_entregar?: string | null
          motivo_del_faltante?: string | null
          con_metrado?: boolean
          codigo_desde?: string | null
          para_el_area?: boolean
          validado_en?: string | null
          validado_por?: string | null
          nota_validacion?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "requerimientos_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimientos_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimientos_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimientos_en_atencion_por_fkey"
            columns: ["en_atencion_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimientos_entregado_por_fkey"
            columns: ["entregado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimientos_listo_en_almacen_por_fkey"
            columns: ["listo_en_almacen_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimientos_revision_stock_por_fkey"
            columns: ["revision_stock_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimientos_validado_por_fkey"
            columns: ["validado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      requerimientos_materiales: {
        Row: {
          id: string
          orden_id: string
          area_destino: string
          solicitado_por: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_id: string
          area_destino: string
          solicitado_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_id?: string
          area_destino?: string
          solicitado_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "requerimientos_materiales_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requerimientos_materiales_solicitado_por_fkey"
            columns: ["solicitado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      roles: {
        Row: {
          id: string
          codigo: string
          nombre: string
          descripcion: string | null
          nivel: number
          es_sistema: boolean
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          codigo: string
          nombre: string
          descripcion?: string | null
          nivel?: number
          es_sistema?: boolean
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          codigo?: string
          nombre?: string
          descripcion?: string | null
          nivel?: number
          es_sistema?: boolean
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: []
      }
      roles_permisos: {
        Row: {
          rol_id: string
          permiso_codigo: string
        }
        Insert: {
          rol_id: string
          permiso_codigo: string
        }
        Update: {
          rol_id?: string
          permiso_codigo?: string
        }
        Relationships: [
          {
            foreignKeyName: "roles_permisos_permiso_codigo_fkey"
            columns: ["permiso_codigo"]
            isOneToOne: false
            referencedRelation: "permisos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "roles_permisos_rol_id_fkey"
            columns: ["rol_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          }
        ]
      }
      rrhh_regla_horas_extras: {
        Row: {
          id: boolean
          horas_tramo1: number
          recargo_tramo1: number
          recargo_tramo2: number
          actualizado_por: string | null
          actualizado_en: string
        }
        Insert: {
          id?: boolean
          horas_tramo1?: number
          recargo_tramo1?: number
          recargo_tramo2?: number
          actualizado_por?: string | null
          actualizado_en?: string
        }
        Update: {
          id?: boolean
          horas_tramo1?: number
          recargo_tramo1?: number
          recargo_tramo2?: number
          actualizado_por?: string | null
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "rrhh_regla_horas_extras_actualizado_por_fkey"
            columns: ["actualizado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      rrhh_regla_tardanza: {
        Row: {
          id: boolean
          tolerancia_minutos: number
          descuento_por_minuto: number
          actualizado_por: string | null
          actualizado_en: string
          tardanzas_por_descuento: number
          porcentaje_descuento: number
        }
        Insert: {
          id?: boolean
          tolerancia_minutos?: number
          descuento_por_minuto?: number
          actualizado_por?: string | null
          actualizado_en?: string
          tardanzas_por_descuento?: number
          porcentaje_descuento?: number
        }
        Update: {
          id?: boolean
          tolerancia_minutos?: number
          descuento_por_minuto?: number
          actualizado_por?: string | null
          actualizado_en?: string
          tardanzas_por_descuento?: number
          porcentaje_descuento?: number
        }
        Relationships: [
          {
            foreignKeyName: "rrhh_regla_tardanza_actualizado_por_fkey"
            columns: ["actualizado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      rxh_personal: {
        Row: {
          id: string
          trabajador_id: string
          nombre: string
          ruc: string
          numero: string
          fecha_emision: string
          periodo_desde: string
          periodo_hasta: string
          concepto: string | null
          monto_fijo: number
          monto_bruto: number
          retencion_porcentaje: number
          retencion_monto: number | null
          monto_neto: number | null
          archivo_ruta: string
          archivo_mime: string
          archivo_tamano: number
          estado: string
          observacion: string | null
          respuesta: string | null
          decidido_por: string | null
          decidido_en: string | null
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          trabajador_id: string
          nombre: string
          ruc: string
          numero: string
          fecha_emision: string
          periodo_desde: string
          periodo_hasta: string
          concepto?: string | null
          monto_fijo: number
          monto_bruto: number
          retencion_porcentaje?: number
          archivo_ruta: string
          archivo_mime: string
          archivo_tamano: number
          estado?: string
          observacion?: string | null
          respuesta?: string | null
          decidido_por?: string | null
          decidido_en?: string | null
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          trabajador_id?: string
          nombre?: string
          ruc?: string
          numero?: string
          fecha_emision?: string
          periodo_desde?: string
          periodo_hasta?: string
          concepto?: string | null
          monto_fijo?: number
          monto_bruto?: number
          retencion_porcentaje?: number
          archivo_ruta?: string
          archivo_mime?: string
          archivo_tamano?: number
          estado?: string
          observacion?: string | null
          respuesta?: string | null
          decidido_por?: string | null
          decidido_en?: string | null
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "rxh_personal_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rxh_personal_decidido_por_fkey"
            columns: ["decidido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rxh_personal_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rxh_personal_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          }
        ]
      }
      rxh_personal_pagos: {
        Row: {
          id: string
          rxh_id: string
          fecha_pago: string
          monto: number
          operacion: string | null
          voucher_ruta: string
          voucher_mime: string
          voucher_tamano: number
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          rxh_id: string
          fecha_pago: string
          monto: number
          operacion?: string | null
          voucher_ruta: string
          voucher_mime: string
          voucher_tamano: number
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          rxh_id?: string
          fecha_pago?: string
          monto?: number
          operacion?: string | null
          voucher_ruta?: string
          voucher_mime?: string
          voucher_tamano?: number
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "rxh_personal_pagos_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rxh_personal_pagos_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rxh_personal_pagos_rxh_id_fkey"
            columns: ["rxh_id"]
            isOneToOne: false
            referencedRelation: "rxh_personal"
            referencedColumns: ["id"]
          }
        ]
      }
      sedes: {
        Row: {
          id: string
          codigo: string
          nombre: string
          direccion: string | null
          telefono: string | null
          responsable: string | null
          capacidad_ot_simultaneas: number | null
          activo: boolean
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          codigo: string
          nombre: string
          direccion?: string | null
          telefono?: string | null
          responsable?: string | null
          capacidad_ot_simultaneas?: number | null
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          codigo?: string
          nombre?: string
          direccion?: string | null
          telefono?: string | null
          responsable?: string | null
          capacidad_ot_simultaneas?: number | null
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: []
      }
      seguimiento_de_compras: {
        Row: {
          id: string
          orden_compra_id: string | null
          orden_servicio_id: string | null
          tipo: string
          motivo: string
          nota: string | null
          fecha_anterior: string | null
          fecha_nueva: string | null
          registrado_por: string
          registrado_en: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          orden_compra_id?: string | null
          orden_servicio_id?: string | null
          tipo: string
          motivo: string
          nota?: string | null
          fecha_anterior?: string | null
          fecha_nueva?: string | null
          registrado_por?: string
          registrado_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          orden_compra_id?: string | null
          orden_servicio_id?: string | null
          tipo?: string
          motivo?: string
          nota?: string | null
          fecha_anterior?: string | null
          fecha_nueva?: string | null
          registrado_por?: string
          registrado_en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "seguimiento_de_compras_orden_compra_id_fkey"
            columns: ["orden_compra_id"]
            isOneToOne: false
            referencedRelation: "ordenes_compra_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "seguimiento_de_compras_orden_servicio_id_fkey"
            columns: ["orden_servicio_id"]
            isOneToOne: false
            referencedRelation: "ordenes_servicio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "seguimiento_de_compras_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      series_documentarias: {
        Row: {
          id: string
          tipo: Database["public"]["Enums"]["tipo_correlativo"]
          serie: string
          prefijo: string
          correlativo_actual: number
          longitud: number
          sede_id: string | null
          activo: boolean
          creado_en: string
          actualizado_en: string
          formato: string
        }
        Insert: {
          id?: string
          tipo: Database["public"]["Enums"]["tipo_correlativo"]
          serie?: string
          prefijo?: string
          correlativo_actual?: number
          longitud?: number
          sede_id?: string | null
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
          formato?: string
        }
        Update: {
          id?: string
          tipo?: Database["public"]["Enums"]["tipo_correlativo"]
          serie?: string
          prefijo?: string
          correlativo_actual?: number
          longitud?: number
          sede_id?: string | null
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
          formato?: string
        }
        Relationships: [
          {
            foreignKeyName: "series_documentarias_sede_id_fkey"
            columns: ["sede_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          }
        ]
      }
      ssoma_accion_eventos: {
        Row: {
          id: string
          accion_id: string
          tipo: string
          responsable_id: string | null
          fecha_limite: string | null
          nota: string | null
          hecho_por: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          accion_id: string
          tipo: string
          responsable_id?: string | null
          fecha_limite?: string | null
          nota?: string | null
          hecho_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          accion_id?: string
          tipo?: string
          responsable_id?: string | null
          fecha_limite?: string | null
          nota?: string | null
          hecho_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ssoma_accion_eventos_accion_id_fkey"
            columns: ["accion_id"]
            isOneToOne: false
            referencedRelation: "ssoma_acciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_accion_eventos_hecho_por_fkey"
            columns: ["hecho_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_accion_eventos_responsable_id_fkey"
            columns: ["responsable_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ssoma_accion_fotos: {
        Row: {
          id: string
          accion_id: string
          evento_id: string
          orden: number
          ruta: string
          mime_type: string
          tamano_bytes: number
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          accion_id: string
          evento_id: string
          orden: number
          ruta: string
          mime_type: string
          tamano_bytes: number
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          accion_id?: string
          evento_id?: string
          orden?: number
          ruta?: string
          mime_type?: string
          tamano_bytes?: number
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ssoma_accion_fotos_accion_id_fkey"
            columns: ["accion_id"]
            isOneToOne: false
            referencedRelation: "ssoma_acciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_accion_fotos_evento_id_fkey"
            columns: ["evento_id"]
            isOneToOne: false
            referencedRelation: "ssoma_accion_eventos"
            referencedColumns: ["id"]
          }
        ]
      }
      ssoma_acciones: {
        Row: {
          id: string
          reporte_id: string | null
          area_id: string
          descripcion: string
          responsable_id: string
          fecha_limite: string
          estado: string
          creado_por: string
          cerrado_por: string | null
          cerrado_en: string | null
          nota_cierre: string | null
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
          respuesta_id: string | null
        }
        Insert: {
          id?: string
          reporte_id?: string | null
          area_id: string
          descripcion: string
          responsable_id: string
          fecha_limite: string
          estado?: string
          creado_por?: string
          cerrado_por?: string | null
          cerrado_en?: string | null
          nota_cierre?: string | null
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          respuesta_id?: string | null
        }
        Update: {
          id?: string
          reporte_id?: string | null
          area_id?: string
          descripcion?: string
          responsable_id?: string
          fecha_limite?: string
          estado?: string
          creado_por?: string
          cerrado_por?: string | null
          cerrado_en?: string | null
          nota_cierre?: string | null
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          respuesta_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ssoma_acciones_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_acciones_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_acciones_cerrado_por_fkey"
            columns: ["cerrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_acciones_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_acciones_reporte_id_fkey"
            columns: ["reporte_id"]
            isOneToOne: false
            referencedRelation: "ssoma_reportes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_acciones_responsable_id_fkey"
            columns: ["responsable_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_acciones_respuesta_id_fkey"
            columns: ["respuesta_id"]
            isOneToOne: false
            referencedRelation: "ssoma_inspeccion_respuestas"
            referencedColumns: ["id"]
          }
        ]
      }
      ssoma_charla_asistentes: {
        Row: {
          id: string
          charla_id: string
          trabajador_id: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          charla_id: string
          trabajador_id: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          charla_id?: string
          trabajador_id?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ssoma_charla_asistentes_charla_id_fkey"
            columns: ["charla_id"]
            isOneToOne: false
            referencedRelation: "ssoma_charlas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_charla_asistentes_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          }
        ]
      }
      ssoma_charla_fotos: {
        Row: {
          id: string
          charla_id: string
          orden: number
          ruta: string
          mime_type: string
          tamano_bytes: number
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          charla_id: string
          orden: number
          ruta: string
          mime_type: string
          tamano_bytes: number
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          charla_id?: string
          orden?: number
          ruta?: string
          mime_type?: string
          tamano_bytes?: number
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ssoma_charla_fotos_charla_id_fkey"
            columns: ["charla_id"]
            isOneToOne: false
            referencedRelation: "ssoma_charlas"
            referencedColumns: ["id"]
          }
        ]
      }
      ssoma_charlas: {
        Row: {
          id: string
          tipo: string
          tema: string
          expositor: string
          fecha: string
          creado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          tipo: string
          tema: string
          expositor: string
          fecha: string
          creado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          tipo?: string
          tema?: string
          expositor?: string
          fecha?: string
          creado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ssoma_charlas_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_charlas_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ssoma_clasificaciones: {
        Row: {
          id: string
          reporte_id: string
          clasificacion: string
          hubo_atencion: boolean | null
          dias_perdidos: number | null
          causa: string
          clasificado_por: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          reporte_id: string
          clasificacion: string
          hubo_atencion?: boolean | null
          dias_perdidos?: number | null
          causa: string
          clasificado_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          reporte_id?: string
          clasificacion?: string
          hubo_atencion?: boolean | null
          dias_perdidos?: number | null
          causa?: string
          clasificado_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ssoma_clasificaciones_clasificado_por_fkey"
            columns: ["clasificado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_clasificaciones_reporte_id_fkey"
            columns: ["reporte_id"]
            isOneToOne: false
            referencedRelation: "ssoma_reportes"
            referencedColumns: ["id"]
          }
        ]
      }
      ssoma_epp_entregas: {
        Row: {
          id: string
          envio_id: string
          movimiento_id: string
          material_id: string
          trabajador_id: string
          cantidad: number
          entregado_el: string
          renovar_el: string
          creado_por: string
          sin_renovacion_por: string | null
          sin_renovacion_en: string | null
          motivo_sin_renovacion: string | null
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          envio_id: string
          movimiento_id: string
          material_id: string
          trabajador_id: string
          cantidad: number
          entregado_el: string
          renovar_el: string
          creado_por?: string
          sin_renovacion_por?: string | null
          sin_renovacion_en?: string | null
          motivo_sin_renovacion?: string | null
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          envio_id?: string
          movimiento_id?: string
          material_id?: string
          trabajador_id?: string
          cantidad?: number
          entregado_el?: string
          renovar_el?: string
          creado_por?: string
          sin_renovacion_por?: string | null
          sin_renovacion_en?: string | null
          motivo_sin_renovacion?: string | null
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ssoma_epp_entregas_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_epp_entregas_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_epp_entregas_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_epp_entregas_movimiento_id_fkey"
            columns: ["movimiento_id"]
            isOneToOne: false
            referencedRelation: "movimientos_materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_epp_entregas_sin_renovacion_por_fkey"
            columns: ["sin_renovacion_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_epp_entregas_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          }
        ]
      }
      ssoma_epp_sin_reparto: {
        Row: {
          id: string
          movimiento_id: string
          motivo: string
          creado_por: string
          deshecho_por: string | null
          deshecho_en: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          movimiento_id: string
          motivo: string
          creado_por?: string
          deshecho_por?: string | null
          deshecho_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          movimiento_id?: string
          motivo?: string
          creado_por?: string
          deshecho_por?: string | null
          deshecho_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ssoma_epp_sin_reparto_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_epp_sin_reparto_deshecho_por_fkey"
            columns: ["deshecho_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_epp_sin_reparto_movimiento_id_fkey"
            columns: ["movimiento_id"]
            isOneToOne: false
            referencedRelation: "movimientos_materiales"
            referencedColumns: ["id"]
          }
        ]
      }
      ssoma_inspeccion_respuestas: {
        Row: {
          id: string
          inspeccion_id: string
          punto_id: string
          orden: number
          texto: string
          resultado: string
          hallazgo: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          inspeccion_id: string
          punto_id: string
          orden: number
          texto: string
          resultado: string
          hallazgo?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          inspeccion_id?: string
          punto_id?: string
          orden?: number
          texto?: string
          resultado?: string
          hallazgo?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ssoma_inspeccion_respuestas_inspeccion_id_fkey"
            columns: ["inspeccion_id"]
            isOneToOne: false
            referencedRelation: "ssoma_inspecciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_inspeccion_respuestas_punto_id_fkey"
            columns: ["punto_id"]
            isOneToOne: false
            referencedRelation: "ssoma_lista_puntos"
            referencedColumns: ["id"]
          }
        ]
      }
      ssoma_inspecciones: {
        Row: {
          id: string
          area_id: string
          fecha: string
          tipo: string
          observacion: string | null
          creado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          area_id: string
          fecha: string
          tipo: string
          observacion?: string | null
          creado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          area_id?: string
          fecha?: string
          tipo?: string
          observacion?: string | null
          creado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ssoma_inspecciones_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_inspecciones_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_inspecciones_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ssoma_lista_puntos: {
        Row: {
          id: string
          area_id: string | null
          texto: string
          orden: number
          activo: boolean
          creado_por: string | null
          retirado_por: string | null
          retirado_en: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          area_id?: string | null
          texto: string
          orden: number
          activo?: boolean
          creado_por?: string | null
          retirado_por?: string | null
          retirado_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          area_id?: string | null
          texto?: string
          orden?: number
          activo?: boolean
          creado_por?: string | null
          retirado_por?: string | null
          retirado_en?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ssoma_lista_puntos_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_lista_puntos_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_lista_puntos_retirado_por_fkey"
            columns: ["retirado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      ssoma_reporte_fotos: {
        Row: {
          id: string
          reporte_id: string
          orden: number
          ruta: string
          mime_type: string
          tamano_bytes: number
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          reporte_id: string
          orden: number
          ruta: string
          mime_type: string
          tamano_bytes: number
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          reporte_id?: string
          orden?: number
          ruta?: string
          mime_type?: string
          tamano_bytes?: number
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "ssoma_reporte_fotos_reporte_id_fkey"
            columns: ["reporte_id"]
            isOneToOne: false
            referencedRelation: "ssoma_reportes"
            referencedColumns: ["id"]
          }
        ]
      }
      ssoma_reportes: {
        Row: {
          id: string
          numero: string
          tipo: string
          area_id: string
          lugar: string
          descripcion: string
          ocurrido_en: string
          hubo_atencion: boolean | null
          trabajador_id: string | null
          estado: string
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
          cerrado_en: string | null
        }
        Insert: {
          id?: string
          numero: string
          tipo: string
          area_id: string
          lugar: string
          descripcion: string
          ocurrido_en: string
          hubo_atencion?: boolean | null
          trabajador_id?: string | null
          estado?: string
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          cerrado_en?: string | null
        }
        Update: {
          id?: string
          numero?: string
          tipo?: string
          area_id?: string
          lugar?: string
          descripcion?: string
          ocurrido_en?: string
          hubo_atencion?: boolean | null
          trabajador_id?: string | null
          estado?: string
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          cerrado_en?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ssoma_reportes_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_reportes_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_reportes_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssoma_reportes_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          }
        ]
      }
      subcontratistas: {
        Row: {
          id: string
          ruc: string
          nombre: string
          telefono: string | null
          banco: string | null
          numero_cuenta: string | null
          cci: string | null
          activo: boolean
          creado_por: string | null
          creado_en: string
          actualizado_en: string
          tipo: string
          foto_ruta: string | null
        }
        Insert: {
          id?: string
          ruc: string
          nombre: string
          telefono?: string | null
          banco?: string | null
          numero_cuenta?: string | null
          cci?: string | null
          activo?: boolean
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          tipo?: string
          foto_ruta?: string | null
        }
        Update: {
          id?: string
          ruc?: string
          nombre?: string
          telefono?: string | null
          banco?: string | null
          numero_cuenta?: string | null
          cci?: string | null
          activo?: boolean
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          tipo?: string
          foto_ruta?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subcontratistas_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      subcontrato_contratos: {
        Row: {
          id: string
          subcontrato_id: string
          archivo_ruta: string
          archivo_nombre: string | null
          archivo_mime: string
          archivo_tamano: number
          subido_por: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id: string
          subcontrato_id: string
          archivo_ruta: string
          archivo_nombre?: string | null
          archivo_mime: string
          archivo_tamano: number
          subido_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          subcontrato_id?: string
          archivo_ruta?: string
          archivo_nombre?: string | null
          archivo_mime?: string
          archivo_tamano?: number
          subido_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "subcontrato_contratos_subcontrato_id_fkey"
            columns: ["subcontrato_id"]
            isOneToOne: false
            referencedRelation: "subcontratos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontrato_contratos_subido_por_fkey"
            columns: ["subido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      subcontrato_costo_historial: {
        Row: {
          id: string
          subcontrato_id: string
          accion: string
          monto: number
          moneda: string
          motivo: string | null
          por: string | null
          en: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          subcontrato_id: string
          accion: string
          monto: number
          moneda: string
          motivo?: string | null
          por?: string | null
          en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          subcontrato_id?: string
          accion?: string
          monto?: number
          moneda?: string
          motivo?: string | null
          por?: string | null
          en?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "subcontrato_costo_historial_por_fkey"
            columns: ["por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontrato_costo_historial_subcontrato_id_fkey"
            columns: ["subcontrato_id"]
            isOneToOne: false
            referencedRelation: "subcontratos"
            referencedColumns: ["id"]
          }
        ]
      }
      subcontratos: {
        Row: {
          id: string
          numero: string
          subcontratista_id: string
          codigo_interno: string
          descripcion: string
          moneda: string
          monto: number
          fecha_inicio: string | null
          fecha_fin: string | null
          estado: string
          terminado_por: string | null
          terminado_en: string | null
          creado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
          area_id: string | null
          inicio_real: string | null
          fin_real: string | null
          fechas_reales_por: string | null
          fechas_reales_en: string | null
          tipo: string
          costo_estado: string | null
          costo_monto: number | null
          costo_pedido_en: string | null
          costo_decidido_por: string | null
          costo_decidido_en: string | null
          costo_motivo: string | null
        }
        Insert: {
          id?: string
          numero: string
          subcontratista_id: string
          codigo_interno: string
          descripcion: string
          moneda: string
          monto: number
          fecha_inicio?: string | null
          fecha_fin?: string | null
          estado?: string
          terminado_por?: string | null
          terminado_en?: string | null
          creado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          area_id?: string | null
          inicio_real?: string | null
          fin_real?: string | null
          fechas_reales_por?: string | null
          fechas_reales_en?: string | null
          tipo?: string
          costo_estado?: string | null
          costo_monto?: number | null
          costo_pedido_en?: string | null
          costo_decidido_por?: string | null
          costo_decidido_en?: string | null
          costo_motivo?: string | null
        }
        Update: {
          id?: string
          numero?: string
          subcontratista_id?: string
          codigo_interno?: string
          descripcion?: string
          moneda?: string
          monto?: number
          fecha_inicio?: string | null
          fecha_fin?: string | null
          estado?: string
          terminado_por?: string | null
          terminado_en?: string | null
          creado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          area_id?: string | null
          inicio_real?: string | null
          fin_real?: string | null
          fechas_reales_por?: string | null
          fechas_reales_en?: string | null
          tipo?: string
          costo_estado?: string | null
          costo_monto?: number | null
          costo_pedido_en?: string | null
          costo_decidido_por?: string | null
          costo_decidido_en?: string | null
          costo_motivo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subcontratos_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontratos_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontratos_costo_decidido_por_fkey"
            columns: ["costo_decidido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontratos_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontratos_fechas_reales_por_fkey"
            columns: ["fechas_reales_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontratos_subcontratista_id_fkey"
            columns: ["subcontratista_id"]
            isOneToOne: false
            referencedRelation: "subcontratistas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontratos_terminado_por_fkey"
            columns: ["terminado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      subfamilias_material: {
        Row: {
          id: string
          categoria_id: string
          nombre: string
          orden_visual: number
          activo: boolean
          creado_por: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          categoria_id: string
          nombre: string
          orden_visual?: number
          activo?: boolean
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          categoria_id?: string
          nombre?: string
          orden_visual?: number
          activo?: boolean
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "subfamilias_material_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "categorias_material"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subfamilias_material_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      tardanzas_justificadas: {
        Row: {
          id: string
          motivo: string
          creado_en: string
        }
        Insert: {
          id: string
          motivo: string
          creado_en?: string
        }
        Update: {
          id?: string
          motivo?: string
          creado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "tardanzas_justificadas_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "asistencias"
            referencedColumns: ["id"]
          }
        ]
      }
      tareos: {
        Row: {
          id: string
          trabajador_id: string
          fecha: string
          codigo_interno: string
          horas: number
          labor: string | null
          costo_hora: number
          costo: number
          registrado_por: string
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          creado_en: string
          actualizado_en: string
          reporte_linea_id: string | null
        }
        Insert: {
          id?: string
          trabajador_id: string
          fecha: string
          codigo_interno: string
          horas: number
          labor?: string | null
          costo_hora: number
          costo: number
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          reporte_linea_id?: string | null
        }
        Update: {
          id?: string
          trabajador_id?: string
          fecha?: string
          codigo_interno?: string
          horas?: number
          labor?: string | null
          costo_hora?: number
          costo?: number
          registrado_por?: string
          anulado_por?: string | null
          anulado_en?: string | null
          motivo_anulacion?: string | null
          creado_en?: string
          actualizado_en?: string
          reporte_linea_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tareos_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareos_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareos_reporte_linea_id_fkey"
            columns: ["reporte_linea_id"]
            isOneToOne: false
            referencedRelation: "reporte_diario_personal"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareos_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          }
        ]
      }
      tiempos_entrega_avisos: {
        Row: {
          id: string
          etapa_id: string | null
          tipo: string
          fin_plan: string | null
          fecha: string
          avisados: number
          creado_en: string
          actualizado_en: string
          codigo: string | null
          entrega: string | null
        }
        Insert: {
          id?: string
          etapa_id?: string | null
          tipo: string
          fin_plan?: string | null
          fecha: string
          avisados?: number
          creado_en?: string
          actualizado_en?: string
          codigo?: string | null
          entrega?: string | null
        }
        Update: {
          id?: string
          etapa_id?: string | null
          tipo?: string
          fin_plan?: string | null
          fecha?: string
          avisados?: number
          creado_en?: string
          actualizado_en?: string
          codigo?: string | null
          entrega?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tiempos_entrega_avisos_etapa_id_fkey"
            columns: ["etapa_id"]
            isOneToOne: false
            referencedRelation: "codigo_etapas"
            referencedColumns: ["id"]
          }
        ]
      }
      tipos_carroceria: {
        Row: {
          id: string
          codigo: string
          nombre: string
          descripcion: string | null
          horas_hombre_estandar: number
          peso_estimado_kg: number
          precio_referencial: number
          moneda_referencial: Database["public"]["Enums"]["moneda"]
          orden_secuencia: number
          activo: boolean
          creado_en: string
          actualizado_en: string
          modelo: string | null
          tipo: string | null
          largo_m: number | null
          ancho_m: number | null
          alto_m: number | null
          capacidad: string | null
          peso_neto_tn: number | null
          carroceria_texto: string | null
          largo_util_m: number | null
          ejes: string | null
          normas: string | null
          tipo_unidad: Database["public"]["Enums"]["tipo_unidad_carroceria"] | null
          categoria_vehicular: Database["public"]["Enums"]["categoria_vehicular"] | null
        }
        Insert: {
          id?: string
          codigo: string
          nombre: string
          descripcion?: string | null
          horas_hombre_estandar?: number
          peso_estimado_kg?: number
          precio_referencial?: number
          moneda_referencial?: Database["public"]["Enums"]["moneda"]
          orden_secuencia?: number
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
          modelo?: string | null
          tipo?: string | null
          largo_m?: number | null
          ancho_m?: number | null
          alto_m?: number | null
          capacidad?: string | null
          peso_neto_tn?: number | null
          carroceria_texto?: string | null
          largo_util_m?: number | null
          ejes?: string | null
          normas?: string | null
          tipo_unidad?: Database["public"]["Enums"]["tipo_unidad_carroceria"] | null
          categoria_vehicular?: Database["public"]["Enums"]["categoria_vehicular"] | null
        }
        Update: {
          id?: string
          codigo?: string
          nombre?: string
          descripcion?: string | null
          horas_hombre_estandar?: number
          peso_estimado_kg?: number
          precio_referencial?: number
          moneda_referencial?: Database["public"]["Enums"]["moneda"]
          orden_secuencia?: number
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
          modelo?: string | null
          tipo?: string | null
          largo_m?: number | null
          ancho_m?: number | null
          alto_m?: number | null
          capacidad?: string | null
          peso_neto_tn?: number | null
          carroceria_texto?: string | null
          largo_util_m?: number | null
          ejes?: string | null
          normas?: string | null
          tipo_unidad?: Database["public"]["Enums"]["tipo_unidad_carroceria"] | null
          categoria_vehicular?: Database["public"]["Enums"]["categoria_vehicular"] | null
        }
        Relationships: []
      }
      tipos_de_cambio: {
        Row: {
          id: string
          fecha: string
          compra: number
          venta: number
          fuente: string
          registrado_por: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          fecha: string
          compra: number
          venta: number
          fuente?: string
          registrado_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          fecha?: string
          compra?: number
          venta?: number
          fuente?: string
          registrado_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "tipos_de_cambio_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      trabajador_costos: {
        Row: {
          id: string
          trabajador_id: string
          costo_mensual: number
          actualizado_por: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          trabajador_id: string
          costo_mensual: number
          actualizado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          trabajador_id?: string
          costo_mensual?: number
          actualizado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "trabajador_costos_actualizado_por_fkey"
            columns: ["actualizado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trabajador_costos_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: true
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          }
        ]
      }
      trabajador_cuentas: {
        Row: {
          id: string
          trabajador_id: string
          banco: string | null
          tipo_cuenta: string
          numero_cuenta: string | null
          cci: string | null
          actualizado_en: string
        }
        Insert: {
          id?: string
          trabajador_id: string
          banco?: string | null
          tipo_cuenta: string
          numero_cuenta?: string | null
          cci?: string | null
          actualizado_en?: string
        }
        Update: {
          id?: string
          trabajador_id?: string
          banco?: string | null
          tipo_cuenta?: string
          numero_cuenta?: string | null
          cci?: string | null
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "trabajador_cuentas_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: true
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          }
        ]
      }
      trabajador_periodos: {
        Row: {
          id: string
          trabajador_id: string
          ingreso: string | null
          baja: string
          registrado_por: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          trabajador_id: string
          ingreso?: string | null
          baja: string
          registrado_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          trabajador_id?: string
          ingreso?: string | null
          baja?: string
          registrado_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "trabajador_periodos_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trabajador_periodos_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          }
        ]
      }
      trabajador_remuneraciones: {
        Row: {
          id: string
          trabajador_id: string
          remuneracion_mensual: number
          actualizado_por: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          trabajador_id: string
          remuneracion_mensual: number
          actualizado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          trabajador_id?: string
          remuneracion_mensual?: number
          actualizado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "trabajador_remuneraciones_actualizado_por_fkey"
            columns: ["actualizado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trabajador_remuneraciones_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: true
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          }
        ]
      }
      trabajador_rxh: {
        Row: {
          id: string
          trabajador_id: string
          ruc: string
          monto_fijo: number
          frecuencia: string
          suspension_cuarta: boolean
          activo: boolean
          actualizado_por: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          trabajador_id: string
          ruc: string
          monto_fijo: number
          frecuencia?: string
          suspension_cuarta?: boolean
          activo?: boolean
          actualizado_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          trabajador_id?: string
          ruc?: string
          monto_fijo?: number
          frecuencia?: string
          suspension_cuarta?: boolean
          activo?: boolean
          actualizado_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "trabajador_rxh_actualizado_por_fkey"
            columns: ["actualizado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trabajador_rxh_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: true
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          }
        ]
      }
      trabajadores: {
        Row: {
          id: string
          nombres: string
          apellidos: string
          dni: string
          cargo: string | null
          area_id: string | null
          hora_entrada: string
          hora_salida: string
          activo: boolean
          creado_por: string
          creado_en: string
          actualizado_en: string
          fecha_ingreso: string | null
          fecha_baja: string | null
          planilla: string
        }
        Insert: {
          id?: string
          nombres: string
          apellidos: string
          dni: string
          cargo?: string | null
          area_id?: string | null
          hora_entrada?: string
          hora_salida?: string
          activo?: boolean
          creado_por?: string
          creado_en?: string
          actualizado_en?: string
          fecha_ingreso?: string | null
          fecha_baja?: string | null
          planilla?: string
        }
        Update: {
          id?: string
          nombres?: string
          apellidos?: string
          dni?: string
          cargo?: string | null
          area_id?: string | null
          hora_entrada?: string
          hora_salida?: string
          activo?: boolean
          creado_por?: string
          creado_en?: string
          actualizado_en?: string
          fecha_ingreso?: string | null
          fecha_baja?: string | null
          planilla?: string
        }
        Relationships: [
          {
            foreignKeyName: "trabajadores_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trabajadores_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      tramite_archivos: {
        Row: {
          id: string
          tramite_id: string
          clase: string
          descripcion: string | null
          archivo_ruta: string
          archivo_nombre: string | null
          archivo_mime: string
          archivo_tamano: number
          subido_por: string
          retirado_por: string | null
          retirado_en: string | null
          retiro_motivo: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id: string
          tramite_id: string
          clase: string
          descripcion?: string | null
          archivo_ruta: string
          archivo_nombre?: string | null
          archivo_mime: string
          archivo_tamano: number
          subido_por?: string
          retirado_por?: string | null
          retirado_en?: string | null
          retiro_motivo?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          tramite_id?: string
          clase?: string
          descripcion?: string | null
          archivo_ruta?: string
          archivo_nombre?: string | null
          archivo_mime?: string
          archivo_tamano?: number
          subido_por?: string
          retirado_por?: string | null
          retirado_en?: string | null
          retiro_motivo?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "tramite_archivos_retirado_por_fkey"
            columns: ["retirado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tramite_archivos_subido_por_fkey"
            columns: ["subido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tramite_archivos_tramite_id_fkey"
            columns: ["tramite_id"]
            isOneToOne: false
            referencedRelation: "tramites"
            referencedColumns: ["id"]
          }
        ]
      }
      tramite_avisos: {
        Row: {
          id: string
          tramite_id: string | null
          tipo: string
          fecha: string | null
          dias: number | null
          dia_revision: string
          avisados: number
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          tramite_id?: string | null
          tipo: string
          fecha?: string | null
          dias?: number | null
          dia_revision: string
          avisados?: number
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          tramite_id?: string | null
          tipo?: string
          fecha?: string | null
          dias?: number | null
          dia_revision?: string
          avisados?: number
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "tramite_avisos_tramite_id_fkey"
            columns: ["tramite_id"]
            isOneToOne: false
            referencedRelation: "tramites"
            referencedColumns: ["id"]
          }
        ]
      }
      tramite_gestiones: {
        Row: {
          id: string
          tramite_id: string
          fecha: string
          detalle: string
          registrado_por: string
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id: string
          tramite_id: string
          fecha: string
          detalle: string
          registrado_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          tramite_id?: string
          fecha?: string
          detalle?: string
          registrado_por?: string
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "tramite_gestiones_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tramite_gestiones_tramite_id_fkey"
            columns: ["tramite_id"]
            isOneToOne: false
            referencedRelation: "tramites"
            referencedColumns: ["id"]
          }
        ]
      }
      tramite_tipos: {
        Row: {
          id: string
          nombre: string
          entidad: string
          ambito: string
          se_renueva: boolean
          dias_aviso: number[]
          activo: boolean
          creado_por: string | null
          creado_en: string
          actualizado_en: string
          dias_desde_termino_ot: number | null
          solo_sin_placa: boolean
        }
        Insert: {
          id?: string
          nombre: string
          entidad: string
          ambito: string
          se_renueva?: boolean
          dias_aviso?: number[]
          activo?: boolean
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          dias_desde_termino_ot?: number | null
          solo_sin_placa?: boolean
        }
        Update: {
          id?: string
          nombre?: string
          entidad?: string
          ambito?: string
          se_renueva?: boolean
          dias_aviso?: number[]
          activo?: boolean
          creado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          dias_desde_termino_ot?: number | null
          solo_sin_placa?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "tramite_tipos_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      tramites: {
        Row: {
          id: string
          numero: string
          tipo_id: string
          tipo_nombre: string
          se_renueva: boolean
          ambito: string
          entidad: string
          asunto: string
          unidad_id: string | null
          cliente_id: string | null
          orden_id: string | null
          expediente: string | null
          fecha_inicio: string | null
          fecha_limite: string | null
          nota: string | null
          estado: string
          anulacion_pedida_por: string | null
          anulacion_pedida_en: string | null
          motivo_anulacion: string | null
          anulacion_rechazada_por: string | null
          anulacion_rechazada_en: string | null
          anulacion_rechazo_motivo: string | null
          anulado_por: string | null
          anulado_en: string | null
          registrado_por: string | null
          creado_en: string
          actualizado_en: string
          fecha_conclusion: string | null
          vigente_hasta: string | null
          concluido_por: string | null
          concluido_en: string | null
          origen: string
          renueva_a: string | null
        }
        Insert: {
          id?: string
          numero: string
          tipo_id: string
          tipo_nombre: string
          se_renueva?: boolean
          ambito: string
          entidad: string
          asunto: string
          unidad_id?: string | null
          cliente_id?: string | null
          orden_id?: string | null
          expediente?: string | null
          fecha_inicio?: string | null
          fecha_limite?: string | null
          nota?: string | null
          estado?: string
          anulacion_pedida_por?: string | null
          anulacion_pedida_en?: string | null
          motivo_anulacion?: string | null
          anulacion_rechazada_por?: string | null
          anulacion_rechazada_en?: string | null
          anulacion_rechazo_motivo?: string | null
          anulado_por?: string | null
          anulado_en?: string | null
          registrado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          fecha_conclusion?: string | null
          vigente_hasta?: string | null
          concluido_por?: string | null
          concluido_en?: string | null
          origen?: string
          renueva_a?: string | null
        }
        Update: {
          id?: string
          numero?: string
          tipo_id?: string
          tipo_nombre?: string
          se_renueva?: boolean
          ambito?: string
          entidad?: string
          asunto?: string
          unidad_id?: string | null
          cliente_id?: string | null
          orden_id?: string | null
          expediente?: string | null
          fecha_inicio?: string | null
          fecha_limite?: string | null
          nota?: string | null
          estado?: string
          anulacion_pedida_por?: string | null
          anulacion_pedida_en?: string | null
          motivo_anulacion?: string | null
          anulacion_rechazada_por?: string | null
          anulacion_rechazada_en?: string | null
          anulacion_rechazo_motivo?: string | null
          anulado_por?: string | null
          anulado_en?: string | null
          registrado_por?: string | null
          creado_en?: string
          actualizado_en?: string
          fecha_conclusion?: string | null
          vigente_hasta?: string | null
          concluido_por?: string | null
          concluido_en?: string | null
          origen?: string
          renueva_a?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tramites_anulacion_pedida_por_fkey"
            columns: ["anulacion_pedida_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tramites_anulacion_rechazada_por_fkey"
            columns: ["anulacion_rechazada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tramites_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tramites_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tramites_concluido_por_fkey"
            columns: ["concluido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tramites_orden_id_fkey"
            columns: ["orden_id"]
            isOneToOne: false
            referencedRelation: "ordenes_trabajo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tramites_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tramites_renueva_a_fkey"
            columns: ["renueva_a"]
            isOneToOne: false
            referencedRelation: "tramites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tramites_tipo_id_fkey"
            columns: ["tipo_id"]
            isOneToOne: false
            referencedRelation: "tramite_tipos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tramites_unidad_id_fkey"
            columns: ["unidad_id"]
            isOneToOne: false
            referencedRelation: "unidades"
            referencedColumns: ["id"]
          }
        ]
      }
      unidad_documentacion: {
        Row: {
          id: string
          unidad_id: string
          actividad: string
          fecha: string
          producto: string
          tipo_vehiculo: string | null
          categoria: string | null
          marca: string | null
          modelo: string | null
          carroceria: string | null
          color: string | null
          largo_m: number | null
          ancho_m: number | null
          alto_m: number | null
          peso_bruto_kg: number | null
          peso_neto_kg: number | null
          carga_util_kg: number | null
          vin: string | null
          ejes: number | null
          ruedas: number | null
          tipo_llanta: string | null
          formula_rodante: string | null
          marca_origen: string | null
          modelo_origen: string | null
          tipo_origen: string | null
          categoria_origen: string | null
          ejes_origen: number | null
          ruedas_origen: number | null
          anio_fabricacion: number | null
          anio_modificacion: number | null
          requiere_modificacion: boolean
          modificacion_detalle: string | null
          nota: string | null
          registrado_por: string | null
          actualizado_por: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          unidad_id: string
          actividad: string
          fecha: string
          producto: string
          tipo_vehiculo?: string | null
          categoria?: string | null
          marca?: string | null
          modelo?: string | null
          carroceria?: string | null
          color?: string | null
          largo_m?: number | null
          ancho_m?: number | null
          alto_m?: number | null
          peso_bruto_kg?: number | null
          peso_neto_kg?: number | null
          vin?: string | null
          ejes?: number | null
          ruedas?: number | null
          tipo_llanta?: string | null
          formula_rodante?: string | null
          marca_origen?: string | null
          modelo_origen?: string | null
          tipo_origen?: string | null
          categoria_origen?: string | null
          ejes_origen?: number | null
          ruedas_origen?: number | null
          anio_fabricacion?: number | null
          anio_modificacion?: number | null
          requiere_modificacion?: boolean
          modificacion_detalle?: string | null
          nota?: string | null
          registrado_por?: string | null
          actualizado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          unidad_id?: string
          actividad?: string
          fecha?: string
          producto?: string
          tipo_vehiculo?: string | null
          categoria?: string | null
          marca?: string | null
          modelo?: string | null
          carroceria?: string | null
          color?: string | null
          largo_m?: number | null
          ancho_m?: number | null
          alto_m?: number | null
          peso_bruto_kg?: number | null
          peso_neto_kg?: number | null
          vin?: string | null
          ejes?: number | null
          ruedas?: number | null
          tipo_llanta?: string | null
          formula_rodante?: string | null
          marca_origen?: string | null
          modelo_origen?: string | null
          tipo_origen?: string | null
          categoria_origen?: string | null
          ejes_origen?: number | null
          ruedas_origen?: number | null
          anio_fabricacion?: number | null
          anio_modificacion?: number | null
          requiere_modificacion?: boolean
          modificacion_detalle?: string | null
          nota?: string | null
          registrado_por?: string | null
          actualizado_por?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "unidad_documentacion_actualizado_por_fkey"
            columns: ["actualizado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unidad_documentacion_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unidad_documentacion_unidad_id_fkey"
            columns: ["unidad_id"]
            isOneToOne: true
            referencedRelation: "unidades"
            referencedColumns: ["id"]
          }
        ]
      }
      unidad_documentos: {
        Row: {
          id: string
          unidad_id: string
          clase: string
          descripcion: string | null
          archivo_ruta: string
          archivo_nombre: string | null
          archivo_mime: string
          archivo_tamano: number
          subido_por: string
          retirado_por: string | null
          retirado_en: string | null
          retiro_motivo: string | null
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id: string
          unidad_id: string
          clase: string
          descripcion?: string | null
          archivo_ruta: string
          archivo_nombre?: string | null
          archivo_mime: string
          archivo_tamano: number
          subido_por?: string
          retirado_por?: string | null
          retirado_en?: string | null
          retiro_motivo?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          unidad_id?: string
          clase?: string
          descripcion?: string | null
          archivo_ruta?: string
          archivo_nombre?: string | null
          archivo_mime?: string
          archivo_tamano?: number
          subido_por?: string
          retirado_por?: string | null
          retirado_en?: string | null
          retiro_motivo?: string | null
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "unidad_documentos_retirado_por_fkey"
            columns: ["retirado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unidad_documentos_subido_por_fkey"
            columns: ["subido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unidad_documentos_unidad_id_fkey"
            columns: ["unidad_id"]
            isOneToOne: false
            referencedRelation: "unidades"
            referencedColumns: ["id"]
          }
        ]
      }
      unidades: {
        Row: {
          id: string
          cliente_id: string | null
          placa: string | null
          tipo_vehiculo: Database["public"]["Enums"]["tipo_vehiculo"]
          marca: string | null
          modelo: string | null
          anio: number | null
          numero_chasis: string | null
          numero_motor: string | null
          color: string | null
          capacidad_m3: number | null
          capacidad_toneladas: number | null
          tipo_carroceria_id: string | null
          observaciones: string | null
          activo: boolean
          creado_en: string
          actualizado_en: string
          creado_por: string | null
          codigo_interno: string | null
          numero_fmi: string | null
          codigo_desde: string | null
        }
        Insert: {
          id?: string
          cliente_id?: string | null
          placa?: string | null
          tipo_vehiculo?: Database["public"]["Enums"]["tipo_vehiculo"]
          marca?: string | null
          modelo?: string | null
          anio?: number | null
          numero_chasis?: string | null
          numero_motor?: string | null
          color?: string | null
          capacidad_m3?: number | null
          capacidad_toneladas?: number | null
          tipo_carroceria_id?: string | null
          observaciones?: string | null
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
          creado_por?: string | null
          codigo_interno?: string | null
          numero_fmi?: string | null
          codigo_desde?: string | null
        }
        Update: {
          id?: string
          cliente_id?: string | null
          placa?: string | null
          tipo_vehiculo?: Database["public"]["Enums"]["tipo_vehiculo"]
          marca?: string | null
          modelo?: string | null
          anio?: number | null
          numero_chasis?: string | null
          numero_motor?: string | null
          color?: string | null
          capacidad_m3?: number | null
          capacidad_toneladas?: number | null
          tipo_carroceria_id?: string | null
          observaciones?: string | null
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
          creado_por?: string | null
          codigo_interno?: string | null
          numero_fmi?: string | null
          codigo_desde?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "unidades_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unidades_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unidades_tipo_carroceria_id_fkey"
            columns: ["tipo_carroceria_id"]
            isOneToOne: false
            referencedRelation: "tipos_carroceria"
            referencedColumns: ["id"]
          }
        ]
      }
      unidades_medida: {
        Row: {
          id: string
          codigo: string
          nombre: string
          magnitud: Database["public"]["Enums"]["magnitud_medida"]
          unidad_base_id: string | null
          factor_conversion: number
          decimales: number
          activo: boolean
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          codigo: string
          nombre: string
          magnitud?: Database["public"]["Enums"]["magnitud_medida"]
          unidad_base_id?: string | null
          factor_conversion?: number
          decimales?: number
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          codigo?: string
          nombre?: string
          magnitud?: Database["public"]["Enums"]["magnitud_medida"]
          unidad_base_id?: string | null
          factor_conversion?: number
          decimales?: number
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "unidades_medida_unidad_base_id_fkey"
            columns: ["unidad_base_id"]
            isOneToOne: false
            referencedRelation: "unidades_medida"
            referencedColumns: ["id"]
          }
        ]
      }
      usuario_datos_reservados: {
        Row: {
          id: string
          usuario_id: string
          documento: string | null
          costo_hora: number
          creado_en: string
          actualizado_en: string
        }
        Insert: {
          id?: string
          usuario_id: string
          documento?: string | null
          costo_hora?: number
          creado_en?: string
          actualizado_en?: string
        }
        Update: {
          id?: string
          usuario_id?: string
          documento?: string | null
          costo_hora?: number
          creado_en?: string
          actualizado_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "usuario_datos_reservados_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: true
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
      usuarios: {
        Row: {
          id: string
          codigo: string | null
          nombres: string
          apellidos: string
          documento: string | null
          correo: string
          telefono: string | null
          cargo: string | null
          rol_id: string
          sede_id: string | null
          es_operario: boolean
          costo_hora: number
          fecha_ingreso: string | null
          foto_url: string | null
          activo: boolean
          creado_en: string
          actualizado_en: string
          area_id: string | null
        }
        Insert: {
          id: string
          codigo?: string | null
          nombres: string
          apellidos: string
          documento?: string | null
          correo: string
          telefono?: string | null
          cargo?: string | null
          rol_id: string
          sede_id?: string | null
          es_operario?: boolean
          costo_hora?: number
          fecha_ingreso?: string | null
          foto_url?: string | null
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
          area_id?: string | null
        }
        Update: {
          id?: string
          codigo?: string | null
          nombres?: string
          apellidos?: string
          documento?: string | null
          correo?: string
          telefono?: string | null
          cargo?: string | null
          rol_id?: string
          sede_id?: string | null
          es_operario?: boolean
          costo_hora?: number
          fecha_ingreso?: string | null
          foto_url?: string | null
          activo?: boolean
          creado_en?: string
          actualizado_en?: string
          area_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_usuarios_auth"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usuarios_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usuarios_rol_id_fkey"
            columns: ["rol_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usuarios_sede_id_fkey"
            columns: ["sede_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          }
        ]
      }
      valorizaciones_material: {
        Row: {
          id: string
          material_id: string
          precio: number
          moneda: string
          observacion: string
          registrado_por: string
          vigente_desde: string
          creado_en: string
          actualizado_en: string
          precio_con_igv: number | null
        }
        Insert: {
          id: string
          material_id: string
          precio: number
          moneda: string
          observacion?: string
          registrado_por?: string
          vigente_desde?: string
          creado_en?: string
          actualizado_en?: string
          precio_con_igv?: number | null
        }
        Update: {
          id?: string
          material_id?: string
          precio?: number
          moneda?: string
          observacion?: string
          registrado_por?: string
          vigente_desde?: string
          creado_en?: string
          actualizado_en?: string
          precio_con_igv?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "valorizaciones_material_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "valorizaciones_material_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          }
        ]
      }
    }
    Views: {
      ot_avance_resumen: {
        Row: {
          id: string | null
          orden_id: string | null
          orden_numero: string | null
          orden_estado: Database["public"]["Enums"]["estado_ot"] | null
          cliente: string | null
          placa: string | null
          etapa_id: string | null
          etapa: string | null
          fecha: string | null
          descripcion: string | null
          avance_porcentaje: number | null
          impedimento: string | null
          registrado_por: string | null
          registrado_por_nombre: string | null
          creado_en: string | null
          fotos: number | null
          revision: string | null
          observacion: string | null
          revisado_en: string | null
          revisado_por_nombre: string | null
          corregido_en: string | null
        }
        Relationships: []
      }
      ot_fechas_clave: {
        Row: {
          orden_id: string | null
          numero: string | null
          fecha_registro: string | null
          limite_os_produccion: string | null
          limite_diseno: string | null
          limite_os_acabados: string | null
          limite_certificados: string | null
          limite_tarjeta_placas: string | null
          primera_os: string | null
          fecha_entrega: string | null
        }
        Relationships: []
      }
      ot_ficha_resumen: {
        Row: {
          orden_id: string | null
          numero: string | null
          accesorios: number | null
          accesorios_verificados: number | null
          pasos: number | null
          pasos_avance_1: number | null
          pasos_avance_2: number | null
          repuestos: number | null
        }
        Relationships: []
      }
      ot_resumen: {
        Row: {
          id: string | null
          numero: string | null
          estado: Database["public"]["Enums"]["estado_ot"] | null
          prioridad: Database["public"]["Enums"]["prioridad_ot"] | null
          tipo_trabajo: Database["public"]["Enums"]["tipo_trabajo_ot"] | null
          sede_id: string | null
          sede: string | null
          cliente_id: string | null
          cliente: string | null
          cliente_documento: string | null
          unidad_id: string | null
          placa: string | null
          tipo_carroceria: string | null
          descripcion: string | null
          fecha_registro: string | null
          fecha_inicio_programada: string | null
          fecha_fin_programada: string | null
          fecha_entrega_comprometida: string | null
          fecha_inicio_real: string | null
          fecha_fin_real: string | null
          avance_porcentaje: number | null
          horas_estimadas: number | null
          horas_reales: number | null
          desviacion_horas: number | null
          responsable_id: string | null
          responsable: string | null
          etapas_total: number | null
          etapas_terminadas: number | null
          etapas_en_proceso: number | null
          dias_atraso: number | null
          dias_habiles_restantes: number | null
          codigo_interno: string | null
          numero_chasis: string | null
          marca: string | null
          modelo: string | null
          abierta_en_taller: boolean | null
          creado_en: string | null
        }
        Relationships: []
      }
      ot_tablero_etapas: {
        Row: {
          etapa_id: string | null
          orden_id: string | null
          ot_numero: string | null
          ot_estado: Database["public"]["Enums"]["estado_ot"] | null
          prioridad: Database["public"]["Enums"]["prioridad_ot"] | null
          sede_id: string | null
          cliente: string | null
          placa: string | null
          etapa_codigo: string | null
          etapa: string | null
          permite_paralelo: boolean | null
          orden_secuencia: number | null
          estado: Database["public"]["Enums"]["estado_etapa_ot"] | null
          avance_porcentaje: number | null
          horas_estimadas: number | null
          fecha_inicio_programada: string | null
          fecha_fin_programada: string | null
          fecha_inicio_real: string | null
          fecha_fin_real: string | null
          responsable_id: string | null
        }
        Relationships: []
      }
      unidad_tablero: {
        Row: {
          orden_id: string | null
          orden_numero: string | null
          orden_estado: Database["public"]["Enums"]["estado_ot"] | null
          prioridad: Database["public"]["Enums"]["prioridad_ot"] | null
          sede_id: string | null
          unidad_id: string | null
          placa: string | null
          tipo_vehiculo: Database["public"]["Enums"]["tipo_vehiculo"] | null
          marca: string | null
          modelo: string | null
          cliente_id: string | null
          cliente: string | null
          tipo_carroceria: string | null
          descripcion: string | null
          avance_porcentaje: number | null
          fecha_entrega_comprometida: string | null
          dias_habiles_restantes: number | null
          responsable: string | null
          etapa_actual: string | null
          estado_etapa: Database["public"]["Enums"]["estado_etapa_ot"] | null
          avance_etapa: number | null
          ultimo_avance_fecha: string | null
          ultimo_avance: string | null
          dias_sin_avance: number | null
          impedimento: string | null
          fotos: number | null
          abierta_en_taller: boolean | null
        }
        Relationships: []
      }
      usuarios_nombre_completo: {
        Row: {
          id: string | null
          nombre_completo: string | null
        }
        Relationships: []
      }
      v_atencion_materiales: {
        Row: {
          requerimiento_id: string | null
          detalle_id: string | null
          orden_id: string | null
          numero_ot: string | null
          area_destino: string | null
          ot_material_id: string | null
          numero_plano: string | null
          plano: string | null
          material_id: string | null
          material_codigo: string | null
          material: string | null
          unidad: string | null
          cantidad_solicitada: number | null
          cantidad_comprada: number | null
          cantidad_recibida: number | null
          cantidad_despachada: number | null
          estado: string | null
          responsables: string | null
          solicitado_por: string | null
          creado_en: string | null
        }
        Relationships: []
      }
      v_compras_credito_sin_comprobante: {
        Row: {
          orden_compra_id: string | null
          orden_id: string | null
          numero_ot: string | null
          proveedor: string | null
          referencia: string | null
          fecha_compra: string | null
          fecha_vencimiento: string | null
          total_estimado: number | null
          moneda: string | null
          numero: string | null
        }
        Relationships: []
      }
      v_cotizaciones_pdf: {
        Row: {
          id: string | null
          numero: string | null
          estado: string | null
          observacion: string | null
          cliente_id: string | null
          cliente: string | null
          tipo_carroceria_id: string | null
          carroceria: string | null
          nombre_archivo: string | null
          ruta_storage: string | null
          tamano_bytes: number | null
          creado_en: string | null
          registrado_por: string | null
          registrado_por_nombre: string | null
          revisado_en: string | null
          revisado_por_nombre: string | null
          orden_id: string | null
          orden_numero: string | null
          orden_estado: string | null
          tuvo_orden: boolean | null
          version: number | null
          mime_type: string | null
          archivo_subido_en: string | null
          monto_venta: number | null
          moneda: Database["public"]["Enums"]["moneda"] | null
          codigo_interno: string | null
          cantidad_unidades: number | null
          ordenes: Json | null
          ordenes_vigentes: number | null
          ordenes_faltantes: number | null
          ordenes_a_otro_comprador: string[] | null
          unidades_a_otro_comprador: Json | null
          reabierta_por_ot_anulada: Json | null
          archivada_en: string | null
          archivada_por_nombre: string | null
          motivo_archivo: string | null
          forma_pago: string | null
        }
        Relationships: []
      }
      v_cotizaciones_pdf_versiones: {
        Row: {
          id: string | null
          cotizacion_id: string | null
          version: number | null
          nombre_archivo: string | null
          ruta_storage: string | null
          mime_type: string | null
          tamano_bytes: number | null
          subido_en: string | null
          observacion: string | null
          rechazado_en: string | null
          rechazado_por_nombre: string | null
          estado_al_archivar: string | null
        }
        Relationships: []
      }
      v_cronograma_ot: {
        Row: {
          etapa_id: string | null
          orden_id: string | null
          etapa_codigo: string | null
          etapa: string | null
          color: string | null
          orden_secuencia: number | null
          area_codigo: string | null
          area_nombre: string | null
          estado: Database["public"]["Enums"]["estado_etapa_ot"] | null
          avance_porcentaje: number | null
          fecha_inicio_programada: string | null
          fecha_fin_programada: string | null
          fecha_inicio_real: string | null
          fecha_fin_real: string | null
          dias: number | null
          plazo: Database["public"]["Enums"]["estado_plazo"] | null
          ultimo_reporte: string | null
          ultimo_reporte_en: string | null
        }
        Relationships: []
      }
      v_cuentas_cobrar_ot: {
        Row: {
          id: string | null
          orden_id: string | null
          numero_ot: string | null
          numero_documento: string | null
          fecha_emision: string | null
          fecha_vencimiento: string | null
          moneda: string | null
          total: number | null
          cobrado: number | null
          saldo: number | null
        }
        Relationships: []
      }
      v_cuentas_pagar: {
        Row: {
          id: string | null
          orden_id: string | null
          numero_ot: string | null
          proveedor: string | null
          numero_documento: string | null
          fecha_emision: string | null
          fecha_vencimiento: string | null
          moneda: string | null
          total: number | null
          pagado: number | null
          saldo: number | null
          condicion_pago: string | null
          tipo: string | null
        }
        Relationships: []
      }
      v_cumplimiento_ot: {
        Row: {
          orden_id: string | null
          numero: string | null
          planos: number | null
          planos_entregados: number | null
          piezas: number | null
          piezas_entregadas: number | null
          piezas_armadas: number | null
          peso_total: number | null
          avance_pct: number | null
          primer_plano: string | null
          ultimo_plano: string | null
        }
        Relationships: []
      }
      v_cumplimiento_piezas: {
        Row: {
          id: string | null
          plano_id: string | null
          orden_id: string | null
          orden_secuencia: number | null
          numero_pieza: string | null
          nombre: string | null
          cantidad: number | null
          es_ensamble: boolean | null
          observacion: string | null
          mtz_inicio: string | null
          mtz_habilitado: boolean | null
          mtz_culminacion: string | null
          mtz_entregado: boolean | null
          mtz_observacion: string | null
          prd_recepcion: string | null
          prd_recibido: boolean | null
          prd_inicio: string | null
          prd_armado: boolean | null
          prd_observacion: string | null
          creado_en: string | null
          actualizado_en: string | null
          avance_pct: number | null
        }
        Relationships: []
      }
      v_cumplimiento_planos: {
        Row: {
          plano_id: string | null
          orden_id: string | null
          orden_secuencia: number | null
          numero_plano: string | null
          nombre: string | null
          peso_pct: number | null
          fecha_entrega: string | null
          observacion: string | null
          piezas: number | null
          piezas_entregadas: number | null
          piezas_armadas: number | null
          avance_pct: number | null
          mtz_desde: string | null
          mtz_hasta: string | null
          prd_desde: string | null
          prd_hasta: string | null
        }
        Relationships: []
      }
      v_documentos_compra_tesoreria: {
        Row: {
          id: string | null
          orden_compra_id: string | null
          tipo: string | null
          nombre_archivo: string | null
          ruta_storage: string | null
          mime_type: string | null
          tamano_bytes: number | null
          subido_por: string | null
          creado_en: string | null
          proveedor: string | null
          referencia: string | null
          fecha_estimada: string | null
          orden_id: string | null
          numero_ot: string | null
          area_destino: string | null
          vinculos_ot: Json | null
        }
        Relationships: []
      }
      v_equipo_diseno_ot: {
        Row: {
          orden_id: string | null
          diseno_lider_id: string | null
          lider_nombre: string | null
          plano_id: string | null
          numero_plano: string | null
          plano_nombre: string | null
          responsable_diseno_id: string | null
          responsable_nombre: string | null
        }
        Relationships: []
      }
      v_existencias_materiales: {
        Row: {
          material_id: string | null
          codigo: string | null
          descripcion: string | null
          unidad: string | null
          existencia: number | null
          reservado: number | null
          disponible: number | null
          almacen: string | null
          categoria: string | null
        }
        Relationships: []
      }
      v_facturas_venta: {
        Row: {
          id: string | null
          codigo_interno: string | null
          cotizacion_pdf_id: string | null
          cotizacion_numero: string | null
          cliente_id: string | null
          cliente: string | null
          numero: string | null
          fecha_emision: string | null
          fecha_vencimiento: string | null
          moneda: string | null
          total: number | null
          concepto: string | null
          ruta_storage: string | null
          nombre_archivo: string | null
          registrado_por: string | null
          registrado_por_puesto: string | null
          creado_en: string | null
          anulada_en: string | null
          motivo_anulacion: string | null
          cobrado: number | null
          cancelada: boolean | null
          saldo: number | null
          ultimo_cobro: string | null
          unidades_cubiertas: number | null
          numero_de_unidad: number | null
          unidades_de_la_cotizacion: number | null
        }
        Relationships: []
      }
      v_facturas_venta_por_unidad: {
        Row: {
          id: string | null
          factura_id: string | null
          numero_de_unidad: number | null
          de_unidades: number | null
          codigo_interno: string | null
          monto: number | null
          cotizacion_pdf_id: string | null
          cotizacion_numero: string | null
          cliente: string | null
          numero: string | null
          fecha_emision: string | null
          fecha_vencimiento: string | null
          moneda: string | null
          total: number | null
          concepto: string | null
          creado_en: string | null
          anulada_en: string | null
          cancelada: boolean | null
          cobrado: number | null
          saldo: number | null
          unidades_cubiertas: number | null
          codigo_al_facturar: string | null
        }
        Relationships: []
      }
      v_flota_avance_diario: {
        Row: {
          id: string | null
          flota_id: string | null
          fecha: string | null
          descripcion: string | null
          avance_porcentaje: number | null
          impedimento: string | null
          creado_en: string | null
          area_id: string | null
          area_codigo: string | null
          area: string | null
          placa: string | null
          unidad: string | null
          cliente: string | null
          trabajo: string | null
          estado: string | null
          registrado_por: string | null
          registrado_por_nombre: string | null
          fotos: number | null
          revision: string | null
          observacion: string | null
          revisado_en: string | null
          revisado_por_nombre: string | null
          corregido_en: string | null
        }
        Relationships: []
      }
      v_flota_unidades: {
        Row: {
          id: string | null
          placa: string | null
          placa_clave: string | null
          descripcion: string | null
          cliente: string | null
          trajo: string | null
          trabajo: string | null
          estado: string | null
          ingreso: string | null
          ingreso_fecha: string | null
          lista_en: string | null
          salio_en: string | null
          retiro: string | null
          sede_id: string | null
          registrado_por: string | null
          registrado_por_nombre: string | null
          ultimo_avance_fecha: string | null
          ultimo_avance: string | null
          area_actual_id: string | null
          area_actual: string | null
          avance_porcentaje: number | null
          dias_sin_avance: number | null
          dias_en_taller: number | null
          impedimento: string | null
          fotos: number | null
          reportes: number | null
        }
        Relationships: []
      }
      v_kardex_almacen: {
        Row: {
          id: string | null
          fecha: string | null
          material_id: string | null
          material_codigo: string | null
          material: string | null
          unidad_medida: string | null
          movimiento: string | null
          origen: string | null
          entrada: number | null
          salida: number | null
          saldo: number | null
          documento: string | null
          unidad_id: string | null
          codigo_unidad: string | null
          orden_id: string | null
          orden_numero: string | null
          recibido_por_nombre: string | null
          registrado_por: string | null
          registrado_por_nombre: string | null
          precio_unitario: number | null
          moneda: string | null
          con_foto: boolean | null
          devolucion_de: string | null
          desde_planilla: boolean | null
          cargado_en: string | null
          almacen: string | null
          codigo_interno: string | null
          requerimiento_linea_id: string | null
          requerimiento_numero: string | null
          con_formato: boolean | null
          formato_pendiente: boolean | null
        }
        Relationships: []
      }
      v_orden_compra_material_pendiente: {
        Row: {
          id: string | null
          requerimiento_id: string | null
          requerimiento_detalle_id: string | null
          proveedor: string | null
          referencia: string | null
          fecha_estimada: string | null
          cantidad_comprada: number | null
          cantidad_recibida: number | null
          cantidad_pendiente: number | null
          orden_compra_id: string | null
        }
        Relationships: []
      }
      v_ot_actividades: {
        Row: {
          id: string | null
          orden_id: string | null
          area_id: string | null
          area_codigo: string | null
          area: string | null
          orden_secuencia: number | null
          nombre: string | null
          detalle: string | null
          referencia: string | null
          peso_pct: number | null
          avance_pct: number | null
          terminada: boolean | null
          ultimo_reporte: string | null
          reportes: number | null
          creado_por: string | null
          creado_en: string | null
          fecha_inicio_plan: string | null
          fecha_fin_plan: string | null
          orden_numero: string | null
          orden_estado: string | null
          abierta_en_taller: boolean | null
          etapa_id: string | null
        }
        Relationships: []
      }
      v_ot_avance_areas: {
        Row: {
          orden_id: string | null
          area_id: string | null
          area_codigo: string | null
          area: string | null
          actividades: number | null
          terminadas: number | null
          peso_repartido: number | null
          avance_pct: number | null
          ultimo_reporte: string | null
          orden_numero: string | null
          orden_estado: string | null
        }
        Relationships: []
      }
      v_ot_avance_diario: {
        Row: {
          id: string | null
          fecha: string | null
          avance_pct: number | null
          nota: string | null
          creado_en: string | null
          actividad_id: string | null
          actividad: string | null
          referencia: string | null
          peso_pct: number | null
          area_id: string | null
          area_codigo: string | null
          area: string | null
          orden_id: string | null
          orden_numero: string | null
          orden_estado: string | null
          orden_descripcion: string | null
          reportado_por: string | null
          reportado_por_nombre: string | null
          acumulado_pct: number | null
          revision: string | null
          observacion: string | null
          revisado_en: string | null
          revisado_por_nombre: string | null
          corregido_en: string | null
        }
        Relationships: []
      }
      v_ot_materiales: {
        Row: {
          id: string | null
          orden_id: string | null
          plano_id: string | null
          numero_plano: string | null
          plano_nombre: string | null
          etapa_id: string | null
          etapa: string | null
          area: string | null
          material_id: string | null
          material_codigo: string | null
          material: string | null
          especificacion_tecnica: string | null
          unidad: string | null
          cantidad: number | null
          observacion: string | null
          creado_por: string | null
          creado_en: string | null
          area_destino: string | null
        }
        Relationships: []
      }
      v_ot_observaciones: {
        Row: {
          id: string | null
          orden_id: string | null
          area_id: string | null
          area_codigo: string | null
          area: string | null
          descripcion: string | null
          registrado_por: string | null
          registrado_por_nombre: string | null
          creado_en: string | null
          resolucion: string | null
          resuelta_por: string | null
          resuelta_por_nombre: string | null
          resuelta_en: string | null
          abierta: boolean | null
        }
        Relationships: []
      }
      v_ot_timeline: {
        Row: {
          orden_id: string | null
          ocurrido_en: string | null
          categoria: string | null
          titulo: string | null
          detalle: string | null
          usuario_id: string | null
          referencia_tabla: string | null
          referencia_id: string | null
          referencia_clave: string | null
          datos: Json | null
        }
        Relationships: []
      }
      v_pendientes_materiales: {
        Row: {
          detalle_id: string | null
          orden_id: string | null
          numero_ot: string | null
          por_aprobar: boolean | null
          por_revisar_stock: boolean | null
          por_comprar: boolean | null
          por_recibir: boolean | null
          por_despachar: boolean | null
        }
        Relationships: []
      }
      v_plazos_por_area: {
        Row: {
          etapa_id: string | null
          orden_id: string | null
          orden_numero: string | null
          area_id: string | null
          area_codigo: string | null
          area_nombre: string | null
          area_encargado: string | null
          etapa_nombre: string | null
          orden_secuencia: number | null
          unidad: string | null
          cliente: string | null
          codigo_interno: string | null
          placa: string | null
          fecha_inicio_programada: string | null
          fecha_fin_programada: string | null
          fecha_fin_real: string | null
          estado: Database["public"]["Enums"]["estado_etapa_ot"] | null
          avance_porcentaje: number | null
          responsable_id: string | null
          dias: number | null
          plazo: Database["public"]["Enums"]["estado_plazo"] | null
          material_lineas: number | null
          material_monto: number | null
          ultimo_reporte_id: string | null
          ultimo_reporte: string | null
          ultimo_reporte_en: string | null
          ultimo_reporte_verificado_en: string | null
        }
        Relationships: []
      }
      v_plazos_resumen: {
        Row: {
          area_codigo: string | null
          area_nombre: string | null
          plazo: Database["public"]["Enums"]["estado_plazo"] | null
          cantidad: number | null
        }
        Relationships: []
      }
      v_rq_lineas_para_salida: {
        Row: {
          linea_id: string | null
          requerimiento_id: string | null
          numero: string | null
          codigo_interno: string | null
          area: string | null
          estado: string | null
          fecha_requerida: string | null
          item: number | null
          descripcion: string | null
          cantidad: number | null
          unidad: string | null
          categoria: string | null
          almacen: string | null
          entregado: number | null
          pendiente: number | null
          material_id: string | null
          material_comprado: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      abiertos_del_material: {
        Args: {
          p_materiales: string[] | null
        }
        Returns: {
          material: string | null
          tipo: string | null
          documento: string | null
          numero: string | null
          codigo_interno: string | null
          cantidad: number | null
          estado: string | null
          unidad: string | null
        }[]
      }
      abrir_informes_mensuales: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      abrir_orden_del_taller: {
        Args: {
          p_placa: string | null
          p_tipo_vehiculo: Database["public"]["Enums"]["tipo_vehiculo"] | null
          p_marca: string | null
          p_modelo: string | null
          p_trabajo: string | null
          p_tipo_trabajo?: Database["public"]["Enums"]["tipo_trabajo_ot"] | null
          p_prioridad?: Database["public"]["Enums"]["prioridad_ot"] | null
        }
        Returns: string
      }
      accesorios_de_cada_unidad: {
        Args: {
          p_materiales: string[] | null
        }
        Returns: {
          material_id: string | null
          codigo: string | null
          saldo: number | null
        }[]
      }
      activar_auditoria: {
        Args: {
          p_tabla: string | null
        }
        Returns: null
      }
      activar_registro_de_prueba: {
        Args: {
          p_tabla: string | null
        }
        Returns: null
      }
      activar_timestamps: {
        Args: {
          p_tabla: string | null
        }
        Returns: null
      }
      activo_en_texto: {
        Args: {
          p_activo: string | null
        }
        Returns: string
      }
      activo_texto: {
        Args: {
          p: string | null
        }
        Returns: string
      }
      activos_adjuntar_documento: {
        Args: {
          p_id: string | null
          p_activo: string | null
          p_transferencia: string | null
          p_tipo: string | null
          p_titulo: string | null
          p_ruta: string | null
          p_nombre: string | null
        }
        Returns: string
      }
      activos_adjuntar_poliza: {
        Args: {
          p_poliza: string | null
          p_ruta: string | null
          p_nombre: string | null
        }
        Returns: string
      }
      activos_anular_pago: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      activos_anular_poliza: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      activos_anular_transferencia: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      activos_dar_de_baja: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      activos_exigir: {
        Args: {
          p_permiso: string | null
        }
        Returns: string
      }
      activos_guardar: {
        Args: {
          p_id: string | null
          p_alta: boolean | null
          p_tipo: string | null
          p_descripcion: string | null
          p_marca: string | null
          p_modelo: string | null
          p_anio: number | null
          p_color: string | null
          p_placa: string | null
          p_vin: string | null
          p_numero_motor: string | null
          p_fecha_adquisicion: string | null
          p_valor: number | null
          p_moneda: string | null
          p_a_cargo_de: string | null
          p_notas: string | null
        }
        Returns: string
      }
      activos_quitar_documento: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      activos_reactivar: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      activos_registrar_pago: {
        Args: {
          p_id: string | null
          p_activo: string | null
          p_poliza: string | null
          p_transferencia: string | null
          p_concepto: string | null
          p_fecha: string | null
          p_monto: number | null
          p_moneda: string | null
          p_descripcion: string | null
          p_ruta: string | null
          p_nombre: string | null
          p_cancela: boolean | null
          p_caja: string | null
          p_monto_cuenta: number | null
        }
        Returns: string
      }
      activos_registrar_poliza: {
        Args: {
          p_id: string | null
          p_activo: string | null
          p_tipo: string | null
          p_aseguradora: string | null
          p_numero: string | null
          p_desde: string | null
          p_hasta: string | null
          p_monto: number | null
          p_moneda: string | null
          p_documento_ruta: string | null
          p_documento_nombre: string | null
        }
        Returns: string
      }
      activos_registrar_transferencia: {
        Args: {
          p_id: string | null
          p_activo: string | null
          p_tipo: string | null
          p_fecha: string | null
          p_adquirente: string | null
          p_documento: string | null
          p_monto: number | null
          p_moneda: string | null
          p_notaria: string | null
          p_notas: string | null
        }
        Returns: string
      }
      activos_ve: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      adjuntar_contrato_subcontrato: {
        Args: {
          p_id: string | null
          p_subcontrato_id: string | null
          p_ruta: string | null
          p_nombre: string | null
        }
        Returns: string
      }
      adjuntar_documento_servicio: {
        Args: {
          p_id: string | null
          p_orden_servicio: string | null
          p_tipo: string | null
          p_numero: string | null
          p_nombre: string | null
          p_ruta: string | null
          p_fecha_emision: string | null
        }
        Returns: string
      }
      adjuntar_documento_unidad: {
        Args: {
          p_id: string | null
          p_unidad: string | null
          p_clase: string | null
          p_descripcion: string | null
          p_ruta: string | null
          p_nombre: string | null
        }
        Returns: string
      }
      adjuntar_ficha_vehiculo_firmada: {
        Args: {
          p_registro: string | null
          p_ruta: string | null
          p_nombre: string | null
        }
        Returns: string
      }
      adquisiciones_control: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          adquisicion_id: string | null
          ordenes: Json | null
          total_oc: number | null
          diferencia: number | null
          control: string | null
        }[]
      }
      almacen_crear_subfamilia: {
        Args: {
          p_id: string | null
          p_categoria: string | null
          p_nombre: string | null
        }
        Returns: string
      }
      almacen_de_material: {
        Args: {
          p_material: string | null
        }
        Returns: string
      }
      almacen_fijar_subfamilia: {
        Args: {
          p_material: string | null
          p_subfamilia: string | null
        }
        Returns: string
      }
      almacen_poner_foto_material: {
        Args: {
          p_material: string | null
          p_ruta: string | null
          p_antes: string | null
        }
        Returns: string
      }
      almacen_quitar_foto_material: {
        Args: {
          p_material: string | null
          p_ruta: string | null
        }
        Returns: string
      }
      almacen_revisar_material: {
        Args: {
          p_id: string | null
          p_descripcion: string | null
          p_categoria_id: string | null
          p_unidad_id: string | null
          p_codigo: string | null
          p_especificacion?: string | null
        }
        Returns: {
          material_id: string | null
          codigo: string | null
          descripcion: string | null
          unidad: string | null
          en_ordenes: number | null
          cambio: boolean | null
          avisados: number | null
        }[]
      }
      almacen_revisar_repetidos: {
        Args: {
          p_uno: string | null
          p_otro: string | null
          p_distintos: boolean | null
        }
        Returns: string
      }
      almacen_unir_material: {
        Args: {
          p_id: string | null
          p_con: string | null
        }
        Returns: {
          material_id: string | null
          codigo: string | null
          descripcion: string | null
          unidad: string | null
          en_ordenes: number | null
          avisados: number | null
        }[]
      }
      almacen_unir_repetidos: {
        Args: {
          p_repetido: string | null
          p_queda: string | null
          p_total: number | null
          p_saldo_repetido: number | null
          p_saldo_queda: number | null
        }
        Returns: {
          codigo: string | null
          descripcion: string | null
          unidad: string | null
          total: number | null
          ordenes: number | null
        }[]
      }
      ampliar_plazo_de_etapa: {
        Args: {
          p_etapa: string | null
          p_nuevo_fin: string | null
          p_dias: number | null
          p_motivo: string | null
          p_fin_visto: string | null
          p_confirmar: boolean | null
        }
        Returns: {
          etapa_id: string | null
          nombre: string | null
          area: string | null
          como: string | null
          inicio_antes: string | null
          inicio_despues: string | null
          fin_antes: string | null
          fin_despues: string | null
          actividades: number | null
        }[]
      }
      anexos_de_la_factura: {
        Args: {
          p_factura: string | null
        }
        Returns: {
          documento_id: string | null
          orden_compra_id: string | null
        }[]
      }
      anotar_conformidad_salida: {
        Args: {
          p_id: string | null
          p_movimiento: string | null
          p_tipo: string | null
          p_cantidad_recibida: number | null
          p_nota: string | null
        }
        Returns: string
      }
      anotar_documentos_recibidos: {
        Args: {
          p_orden_compra: string | null
          p_orden_servicio: string | null
          p_facturas: string[] | null
          p_sin_comprobante: boolean | null
          p_guia: string | null
          p_llegada: string | null
          p_observacion: string | null
          p_mostrado: string | null
        }
        Returns: string
      }
      anotar_envio: {
        Args: {
          p_registro: string | null
          p_momento: string | null
          p_envio: Json | null
        }
        Returns: string
      }
      anotar_motivo_atraso: {
        Args: {
          p_id: string | null
          p_tipo: string | null
          p_documento: string | null
          p_motivo: string | null
          p_nota: string | null
        }
        Returns: string
      }
      anotar_salidas_de_antes: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      antes_de_dar_el_codigo: {
        Args: {
          p_cotizacion: string | null
          p_unidad: number | null
          p_codigo: string | null
          p_orden: string | null
        }
        Returns: {
          que: string | null
          codigo: string | null
          ot: string | null
          lleva: string | null
        }[]
      }
      anticipo_sin_descontar_del_ruc: {
        Args: {
          p_ruc: string | null
          p_moneda: string | null
        }
        Returns: {
          monto: number | null
          compras: string | null
        }[]
      }
      anticipos_sin_descontar: {
        Args: Record<PropertyKey, never>
        Returns: {
          orden_compra_id: string | null
          oc: string | null
          ruc: string | null
          moneda: string | null
          monto: number | null
          ultimo_pago: string | null
        }[]
      }
      anular_acta_de_conformidad: {
        Args: {
          p_entrega: string | null
          p_motivo: string | null
          p_ya_se_entrego: boolean | null
          p_constancia_tambien_mal?: boolean | null
        }
        Returns: Json
      }
      anular_adquisicion: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_asistencia: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_asistencia_por_confirmar: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_cobro_factura: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_devolucion_compra: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_documento_compra: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_documento_servicio: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_factura_venta: {
        Args: {
          p_factura: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_gasto_del_mes: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_gasto_general: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_guia_remision: {
        Args: {
          p_guia: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_movimiento_caja: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_nota_credito: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_orden_compra: {
        Args: {
          p_compra: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_pago_compra: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_pago_factura: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_pago_parte_con_boleta: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_pago_planilla_diaria: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_pago_recibo_honorarios: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_pago_servicio: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_planilla_diaria: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_plano_codigo: {
        Args: {
          p_plano: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_prestamo_entre_codigos: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_recibo_honorarios: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_reembolso_nota_credito: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_registro_vehiculo: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_reporte_diario: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_requerimiento: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      anular_subcontrato: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      aprobar_compra: {
        Args: {
          p_compra: string | null
        }
        Returns: string
      }
      aprobar_cotizacion_con_ot: {
        Args: {
          p_cotizacion: string | null
          p_orden: string | null
          p_codigo_interno: string | null
          p_numero_ot: string | null
          p_tipo_unidad: Database["public"]["Enums"]["tipo_unidad_carroceria"] | null
          p_fecha_entrega: string | null
          p_ruta_pdf: string | null
          p_nombre_pdf: string | null
          p_tamano_pdf: number | null
          p_marca?: string | null
          p_modelo?: string | null
        }
        Returns: string
      }
      aprobar_orden_servicio: {
        Args: {
          p_id: string | null
        }
        Returns: string
      }
      archivar_cotizacion: {
        Args: {
          p_cotizacion: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      archivo_de_activo_anotado: {
        Args: {
          p_ruta: string | null
        }
        Returns: boolean
      }
      archivo_de_cotizacion_aprobada: {
        Args: {
          p_nombre: string | null
        }
        Returns: boolean
      }
      archivo_de_diseno_subido: {
        Args: {
          p_ruta: string | null
          p_tipos: string[] | null
          p_tope: number | null
        }
        Returns: Json
      }
      archivo_ot_vinculado: {
        Args: {
          p_ruta: string | null
        }
        Returns: boolean
      }
      archivo_plano_vinculado: {
        Args: {
          p_ruta: string | null
        }
        Returns: boolean
      }
      archivo_subido_por_mi: {
        Args: {
          p_bucket: string | null
          p_ruta: string | null
          p_carpeta: string | null
          p_tipos: string[] | null
        }
        Returns: string
      }
      area_con_quien_marque: {
        Args: {
          p_area: string | null
        }
        Returns: boolean
      }
      area_de_etapa_de_diseno: {
        Args: {
          p_area: string | null
        }
        Returns: boolean
      }
      area_de_mis_requerimientos: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      area_del_usuario: {
        Args: {
          p_usuario: string | null
        }
        Returns: string
      }
      area_del_vobo_de_verificacion: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      area_que_compra: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      area_tiene_objetivos: {
        Args: {
          p_codigo: string | null
        }
        Returns: boolean
      }
      areas_de_la_unidad: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          area_id: string | null
          area: string | null
          con_etapa: boolean | null
          peso_de_sus_planos: number | null
          marca_id: string | null
          motivo: string | null
          marcada_en: string | null
          marcada_por_puesto: string | null
        }[]
      }
      areas_para_repartir_etapas: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          codigo: string | null
          nombre: string | null
        }[]
      }
      areas_que_terminan_la_unidad: {
        Args: Record<PropertyKey, never>
        Returns: {
          area_id: string | null
          area: string | null
          lugar: number | null
        }[]
      }
      armar_ficha_ot: {
        Args: {
          p_orden: string | null
        }
        Returns: null
      }
      asignar_equipo_diseno: {
        Args: {
          p_orden: string | null
          p_lider: string | null
          p_responsables: Json | null
        }
        Returns: null
      }
      asignar_responsable_de_etapa: {
        Args: {
          p_etapa: string | null
          p_trabajador: string | null
        }
        Returns: string
      }
      asignar_responsables_ot: {
        Args: {
          p_orden_id: string | null
        }
        Returns: number
      }
      asistencia_buscar_por_dni: {
        Args: {
          p_dni: string | null
        }
        Returns: string
      }
      atender_conformidad_salida: {
        Args: {
          p_id: string | null
          p_respuesta: string | null
        }
        Returns: string
      }
      autorizar_insumos: {
        Args: {
          p_requerimiento: string | null
          p_items: number[] | null
          p_autoriza: boolean | null
          p_nota: string | null
        }
        Returns: string
      }
      avance_de_ordenes: {
        Args: {
          p_ordenes: string[] | null
        }
        Returns: {
          orden_id: string | null
          avance: number | null
          codigo_interno: string | null
          del_codigo: boolean | null
        }[]
      }
      avance_de_requerimientos: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          requerimiento_id: string | null
          porcentaje: number | null
          etapa: string | null
          lineas: Json | null
        }[]
      }
      avance_en_entero: {
        Args: {
          p: number | null
        }
        Returns: number
      }
      avanzar_orden_servicio: {
        Args: {
          p_id: string | null
          p_paso: string | null
          p_nota: string | null
        }
        Returns: string
      }
      averia_la_ve: {
        Args: {
          p_id: string | null
        }
        Returns: boolean
      }
      averia_que_repite: {
        Args: {
          p_equipo: string | null
          p_averia: string | null
          p_creado: string | null
        }
        Returns: string
      }
      averias_a_quien_se_aviso: {
        Args: {
          p_averia: string | null
        }
        Returns: {
          mantenimiento: boolean | null
          responsable: boolean | null
          ssoma: boolean | null
          gerencia: boolean | null
        }[]
      }
      averias_anotar_fotos: {
        Args: {
          p_averia: string | null
          p_fotos: Json | null
        }
        Returns: null
      }
      averias_anular: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: {
          averia: string | null
          equipo_vuelve_a: string | null
          sigue_parado_por: string | null
        }[]
      }
      averias_areas_de_la_cuenta: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      averias_atender: {
        Args: {
          p_id: string | null
          p_diagnostico: string | null
        }
        Returns: {
          averia: string | null
          estado: string | null
        }[]
      }
      averias_cerrar: {
        Args: {
          p_id: string | null
          p_trabajo: string | null
          p_horas: number | null
        }
        Returns: {
          averia: string | null
          equipo_vuelve_a: string | null
          sigue_parado_por: string | null
          avisada: boolean | null
          equipo_estado: string | null
          confirma: string | null
        }[]
      }
      averias_confirmar: {
        Args: {
          p_id: string | null
          p_quedo_bien: boolean | null
          p_nota: string | null
        }
        Returns: {
          averia: string | null
          estado: string | null
          equipo_parado: boolean | null
          avisado_a: string | null
        }[]
      }
      averias_confirmar_equipo: {
        Args: {
          p_id: string | null
          p_equipo: string | null
        }
        Returns: {
          averia: string | null
          codigo_equipo: string | null
          equipo_parado: boolean | null
        }[]
      }
      averias_enlazar_rq: {
        Args: {
          p_enlace: string | null
          p_averia: string | null
          p_requerimiento: string | null
          p_nota: string | null
        }
        Returns: {
          enlace: string | null
          numero_rq: string | null
        }[]
      }
      averias_equipos_para_elegir: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          codigo: string | null
          descripcion: string | null
          categoria: string | null
          marca: string | null
          area_id: string | null
          area: string | null
          ubicacion: string | null
          estado: string | null
        }[]
      }
      averias_exigir_mantenimiento: {
        Args: Record<PropertyKey, never>
        Returns: null
      }
      averias_foto_anotada: {
        Args: {
          p_ruta: string | null
        }
        Returns: boolean
      }
      averias_por_confirmar: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      averias_puede_confirmar: {
        Args: {
          p_registrado_por: string | null
          p_area: string | null
        }
        Returns: boolean
      }
      averias_quitar_rq: {
        Args: {
          p_enlace: string | null
        }
        Returns: {
          enlace: string | null
          numero_rq: string | null
        }[]
      }
      averias_reportar: {
        Args: {
          p_id: string | null
          p_equipo: string | null
          p_tipo: string | null
          p_detiene: boolean | null
          p_riesgo: boolean | null
          p_descripcion: string | null
          p_fotos: Json | null
          p_equipo_escrito: string | null
          p_area: string | null
        }
        Returns: {
          averia: string | null
          numero_averia: string | null
          codigo_equipo: string | null
          equipo_parado: boolean | null
          aviso_mantenimiento: boolean | null
          aviso_responsable: boolean | null
          aviso_ssoma: boolean | null
          aviso_gerencia: boolean | null
        }[]
      }
      averias_rq_enlazados: {
        Args: {
          p_averias: string[] | null
        }
        Returns: {
          enlace: string | null
          averia: string | null
          requerimiento: string | null
          numero: string | null
          estado: string | null
          nota: string | null
          enlazado_en: string | null
          puede_abrir: boolean | null
        }[]
      }
      averias_rq_para_enlazar: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          numero: string | null
          tipo: string | null
          area: string | null
          codigo_interno: string | null
          estado: string | null
          justificacion: string | null
          creado_en: string | null
        }[]
      }
      averias_soltar_el_equipo: {
        Args: {
          p_id: string | null
          p_vuelve_a: string | null
        }
        Returns: {
          vuelve_a: string | null
          sigue_parado_por: string | null
        }[]
      }
      averias_ve_las_de_riesgo: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      averias_visibles: {
        Args: {
          p_id: string | null
          p_equipo?: string | null
        }
        Returns: {
          id: string | null
          numero: string | null
          tipo: string | null
          detiene_trabajo: boolean | null
          riesgo_personas: boolean | null
          descripcion: string | null
          estado: string | null
          creado_en: string | null
          dias_en_espera: number | null
          alcance: string | null
          equipo_id: string | null
          equipo_codigo: string | null
          equipo_descripcion: string | null
          equipo_ubicacion: string | null
          equipo_estado: string | null
          area_id: string | null
          area: string | null
          paro_el_equipo: boolean | null
          reporto: string | null
          reporto_puesto: string | null
          fotos: number | null
          anulado_en: string | null
          anulo: string | null
          motivo_anulacion: string | null
          gravedad: number | null
          espera_de: string | null
          espera_desde: string | null
          es_mia: boolean | null
          diagnostico: string | null
          atendida_en: string | null
          atendio: string | null
          trabajo_hecho: string | null
          horas_parado: number | null
          cerrada_en: string | null
          cerro: string | null
          confirmada_en: string | null
          nota_de_quien_reporto: string | null
          veces_reabierta: number | null
          paro_al_reportar: boolean | null
          equipo_parado_desde: string | null
          rq_enlazados: number | null
          diagnostico_de: string | null
          diagnostico_en: string | null
          puede_confirmar: boolean | null
          reporto_activo: boolean | null
          confirmo_en_lugar: string | null
          devolvio_en_lugar: string | null
          repite_a: string | null
          confirma: string | null
        }[]
      }
      avisar_a_diseno: {
        Args: {
          p_titulo: string | null
          p_cuerpo: string | null
          p_ruta: string | null
          p_tabla: string | null
          p_id: string | null
        }
        Returns: null
      }
      avisar_a_diseno_de_la_unidad: {
        Args: {
          p_material: string | null
          p_antes: string | null
          p_quien: string | null
        }
        Returns: null
      }
      avisar_a_permiso: {
        Args: {
          p_permiso: string | null
          p_titulo: string | null
          p_cuerpo: string | null
          p_ruta: string | null
          p_tabla: string | null
          p_id: string | null
        }
        Returns: null
      }
      avisar_a_quien_tiene: {
        Args: {
          p_permiso: string | null
          p_titulo: string | null
          p_cuerpo: string | null
          p_ruta: string | null
          p_compra: string | null
          p_excepto?: string | null
        }
        Returns: null
      }
      avisar_area_de_la_etapa: {
        Args: {
          p_area: string | null
          p_codigo: string | null
          p_titulo: string | null
          p_cuerpo: string | null
          p_etapa: string | null
        }
        Returns: number
      }
      avisar_area_del_plano: {
        Args: {
          p_area: string | null
          p_titulo: string | null
          p_cuerpo: string | null
          p_plano: string | null
        }
        Returns: null
      }
      avisar_area_del_subcontrato: {
        Args: {
          p_area: string | null
          p_titulo: string | null
          p_cuerpo: string | null
          p_subcontrato: string | null
        }
        Returns: null
      }
      avisar_material_corregido: {
        Args: {
          p_id: string | null
          p_titulo: string | null
          p_cuerpo: string | null
        }
        Returns: number
      }
      avisar_pago_directo: {
        Args: {
          p_compras: string[] | null
        }
        Returns: null
      }
      avisar_pago_por_confirmar: {
        Args: {
          p_compras: string[] | null
        }
        Returns: null
      }
      avisar_por_facturar: {
        Args: {
          p_orden: string | null
          p_factura_anulada: string | null
        }
        Returns: null
      }
      avisar_reembolso_a_tesoreria: {
        Args: {
          p_compra: string | null
          p_nombre: string | null
          p_vale: number | null
          p_moneda: string | null
          p_texto: string | null
        }
        Returns: null
      }
      avisar_si_el_codigo_pasa_la_entrega: {
        Args: {
          p_codigo: string | null
        }
        Returns: number
      }
      avisar_tiempos_de_entrega: {
        Args: {
          p_area: string | null
          p_codigo: string | null
          p_titulo: string | null
          p_cuerpo: string | null
          p_tabla: string | null
          p_id: string | null
          p_gerencia: boolean | null
        }
        Returns: number
      }
      avisar_tramite: {
        Args: {
          p_tramite: string | null
          p_titulo: string | null
          p_cuerpo: string | null
          p_gerencia: boolean | null
        }
        Returns: number
      }
      avisos_hechos_de_lo_que_no_llego: {
        Args: {
          p_compra: string | null
        }
        Returns: string[]
      }
      bloquear_cierre: {
        Args: {
          p_compras: string[] | null
          p_factura?: string | null
        }
        Returns: string[]
      }
      bloquear_facturas_de_las_compras: {
        Args: {
          p_compras: string[] | null
        }
        Returns: null
      }
      bloquear_mes_de_planilla: {
        Args: {
          p_periodo: string | null
        }
        Returns: null
      }
      caja_anular_por_pago: {
        Args: {
          p_origen: string | null
          p_origen_id: string | null
          p_motivo: string | null
          p_que: string | null
        }
        Returns: null
      }
      caja_codigos_internos: {
        Args: Record<PropertyKey, never>
        Returns: {
          codigo: string | null
        }[]
      }
      caja_del_dia: {
        Args: {
          p_fecha: string | null
        }
        Returns: {
          caja_id: string | null
          nombre: string | null
          tipo: string | null
          banco: string | null
          moneda: string | null
          activa: boolean | null
          fecha_inicio: string | null
          saldo_alta: number | null
          saldo_inicial: number | null
          ingresos: number | null
          egresos: number | null
          saldo_final: number | null
          movimientos: number | null
          cierre_id: string | null
          saldo_banco: number | null
          diferencia: number | null
          observaciones: string | null
          cerrado_en: string | null
          cerrado_por: string | null
          ultimo_cierre: string | null
          primer_dia_sin_cerrar: string | null
          con_movimientos: boolean | null
        }[]
      }
      caja_dia_abierto: {
        Args: {
          p_caja: string | null
          p_fecha: string | null
        }
        Returns: string
      }
      caja_es_la_misma: {
        Args: {
          p_origen: string | null
          p_origen_id: string | null
          p_caja: string | null
          p_monto: number | null
          p_moneda: string | null
          p_monto_cuenta: number | null
        }
        Returns: boolean
      }
      caja_monto_en_la_cuenta: {
        Args: {
          p_caja: string | null
          p_monto: number | null
          p_moneda: string | null
          p_monto_cuenta: number | null
          p_entra: boolean | null
        }
        Returns: {
          monto: number | null
          cambio: number | null
        }
      }
      caja_mover_por_pago: {
        Args: {
          p_origen: string | null
          p_origen_id: string | null
          p_tipo: string | null
          p_caja: string | null
          p_fecha: string | null
          p_monto: number | null
          p_moneda: string | null
          p_monto_cuenta: number | null
          p_descripcion: string | null
          p_codigo: string | null
          p_operacion: string | null
        }
        Returns: string
      }
      caja_origen_en_palabras: {
        Args: {
          p_origen: string | null
        }
        Returns: string
      }
      caja_origen_entra: {
        Args: {
          p_origen: string | null
        }
        Returns: boolean
      }
      caja_origen_nombre: {
        Args: {
          p_origen: string | null
        }
        Returns: string
      }
      caja_saldo_al_empezar: {
        Args: {
          p_caja: string | null
          p_fecha: string | null
        }
        Returns: number
      }
      caja_su_documento_suma_al_costeo: {
        Args: {
          p_origen: string | null
          p_origen_id: string | null
        }
        Returns: boolean
      }
      caja_texto_fecha: {
        Args: {
          p_fecha: string | null
        }
        Returns: string
      }
      caja_texto_monto: {
        Args: {
          p_monto: number | null
          p_moneda: string | null
        }
        Returns: string
      }
      caja_tomar_lo_anotado: {
        Args: {
          p_origen: string | null
          p_origen_id: string | null
          p_tipo: string | null
          p_movimiento: string | null
          p_monto: number | null
          p_moneda: string | null
          p_monto_cuenta: number | null
          p_descripcion: string | null
          p_operacion: string | null
        }
        Returns: string
      }
      calidad_anotar_fotos: {
        Args: {
          p_inspeccion: string | null
          p_paso: string | null
          p_fotos: Json | null
        }
        Returns: number
      }
      calidad_anular_inspeccion: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      calidad_avisar_al_area: {
        Args: {
          p_inspeccion: string | null
          p_titulo: string | null
          p_cuerpo: string | null
        }
        Returns: string
      }
      calidad_codigos_para_inspeccionar: {
        Args: Record<PropertyKey, never>
        Returns: {
          codigo: string | null
          ot_numero: string | null
          cliente: string | null
          unidad: string | null
          etapas: number | null
        }[]
      }
      calidad_es_del_area: {
        Args: {
          p_area: string | null
        }
        Returns: boolean
      }
      calidad_etapas_del_codigo: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          id: string | null
          codigo: string | null
          orden: number | null
          nombre: string | null
          padre_id: string | null
          area_id: string | null
          area: string | null
          terminada: boolean | null
        }[]
      }
      calidad_foto_anotada: {
        Args: {
          p_ruta: string | null
        }
        Returns: boolean
      }
      calidad_inspeccionar: {
        Args: {
          p_id: string | null
          p_codigo: string | null
          p_etapa: string | null
          p_area: string | null
          p_resultado: string | null
          p_observacion: string | null
          p_fotos: Json | null
        }
        Returns: {
          inspeccion: string | null
          avisado: string | null
        }[]
      }
      calidad_inspecciones_visibles: {
        Args: {
          p_id: string | null
        }
        Returns: {
          id: string | null
          codigo_interno: string | null
          etapa: string | null
          etapa_orden: number | null
          area_id: string | null
          area_codigo: string | null
          area: string | null
          resultado: string | null
          observacion: string | null
          estado: string | null
          creado_en: string | null
          registro_puesto: string | null
          dias_abierta: number | null
          ultimo_paso: string | null
          ultimo_paso_en: string | null
          fotos: number | null
          pasos: number | null
          alcance: string | null
          puede_corregir: boolean | null
          puede_revisar: boolean | null
          anulado_en: string | null
          anulo_puesto: string | null
          motivo_anulacion: string | null
        }[]
      }
      calidad_pasos_de_la_inspeccion: {
        Args: {
          p_inspeccion: string | null
        }
        Returns: {
          id: string | null
          tipo: string | null
          nota: string | null
          puesto: string | null
          creado_en: string | null
          fotos: number | null
        }[]
      }
      calidad_registrar_paso: {
        Args: {
          p_id: string | null
          p_inspeccion: string | null
          p_tipo: string | null
          p_nota: string | null
          p_fotos: Json | null
        }
        Returns: {
          paso: string | null
          estado: string | null
          avisado: string | null
        }[]
      }
      cambiar_accesorios_de_la_ot: {
        Args: {
          p_orden: string | null
          p_version: number | null
          p_motivo: string | null
          p_accesorios: Json | null
          p_ruta_pdf: string | null
          p_nombre_pdf: string | null
          p_tamano_pdf: number | null
        }
        Returns: string
      }
      cambiar_clave_personal: {
        Args: {
          p_usuario: string | null
          p_clave: string | null
        }
        Returns: null
      }
      cambiar_cliente_de_la_ot: {
        Args: {
          p_orden: string | null
          p_version: string | null
          p_cotizacion: string | null
          p_fecha_entrega: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      cambiar_codigo_en_el_texto: {
        Args: {
          p_texto: string | null
          p_antes: string | null
          p_ahora: string | null
        }
        Returns: string
      }
      cambiar_estado_personal: {
        Args: {
          p_usuario: string | null
          p_activo: boolean | null
        }
        Returns: null
      }
      cambiar_estado_subcontrato: {
        Args: {
          p_id: string | null
          p_estado: string | null
        }
        Returns: string
      }
      cambiar_lo_que_no_se_compra: {
        Args: {
          p_compra: string | null
          p_lineas: Json | null
        }
        Returns: number
      }
      cambiar_regla_entre_areas: {
        Args: {
          p_codigo: string | null
          p_modo: string | null
          p_dias: number | null
          p_motivo: string | null
        }
        Returns: null
      }
      cambio_de_accesorios_guardado: {
        Args: {
          p_orden: string | null
          p_version: number | null
          p_motivo: string | null
          p_accesorios: Json | null
        }
        Returns: {
          estado: string | null
          cambio: string | null
        }[]
      }
      cambio_de_la_factura_de_servicio: {
        Args: {
          p_orden_servicio: string | null
        }
        Returns: null
      }
      cambio_de_los_servicios: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          orden_servicio_id: string | null
          origen: string | null
          dia: string | null
          registrado_el: string | null
          se_espera: boolean | null
          fijo: boolean | null
        }[]
      }
      cambio_del_dia: {
        Args: {
          p_fecha: string | null
          p_operacion?: string | null
        }
        Returns: number
      }
      cambios_de_accesorios: {
        Args: {
          p_orden?: string | null
          p_codigo?: string | null
          p_cambio?: string | null
        }
        Returns: {
          id: string | null
          orden_id: string | null
          orden_numero: string | null
          codigo_interno: string | null
          version: number | null
          motivo: string | null
          cambios: Json | null
          aviso: string | null
          hecho_por: string | null
          hecho_por_puesto: string | null
          creado_en: string | null
          frentes: Json | null
          mi_frente: string | null
          me_toca: boolean | null
          ve_la_ot: boolean | null
          ot_anulada: boolean | null
        }[]
      }
      cambios_de_accesorios_por_enterarme: {
        Args: Record<PropertyKey, never>
        Returns: {
          cantidad: number | null
          primero: string | null
        }[]
      }
      cambios_de_cliente: {
        Args: {
          p_orden?: string | null
          p_codigo?: string | null
          p_cambio?: string | null
        }
        Returns: {
          id: string | null
          tipo: string | null
          orden_id: string | null
          orden_numero: string | null
          codigo_interno: string | null
          cliente_antes: string | null
          cliente_despues: string | null
          cotizacion_antes: string | null
          cotizacion_despues: string | null
          fecha_entrega_antes: string | null
          fecha_entrega_despues: string | null
          motivo: string | null
          aviso: string | null
          hecho_por: string | null
          hecho_por_puesto: string | null
          creado_en: string | null
          frentes: Json | null
          mi_frente: string | null
          me_toca: boolean | null
          ve_la_ot: boolean | null
          pdf_pendiente: boolean | null
          vigente: boolean | null
          vigente_id: string | null
          ot_anulada: boolean | null
        }[]
      }
      cambios_de_cliente_por_enterarme: {
        Args: Record<PropertyKey, never>
        Returns: {
          cantidad: number | null
          primero: string | null
        }[]
      }
      camino_de_las_salidas: {
        Args: {
          p_cotizacion: string | null
          p_sin: string | null
        }
        Returns: {
          orden_id: string | null
          salio_en: string | null
          anulada: boolean | null
        }[]
      }
      cancelar_venta_reabierta: {
        Args: {
          p_cotizacion: string | null
          p_motivo: string | null
        }
        Returns: null
      }
      cantidad_en_texto: {
        Args: {
          p: number | null
        }
        Returns: string
      }
      cargar_codigo_y_ot_de_cotizacion: {
        Args: {
          p_cotizacion: string | null
          p_orden: string | null
          p_codigo_interno: string | null
          p_numero_ot: string | null
          p_tipo_unidad: Database["public"]["Enums"]["tipo_unidad_carroceria"] | null
          p_fecha_entrega: string | null
          p_ruta_pdf: string | null
          p_nombre_pdf: string | null
          p_tamano_pdf: number | null
          p_marca?: string | null
          p_modelo?: string | null
          p_unidad?: number | null
        }
        Returns: string
      }
      cargar_cronograma: {
        Args: {
          p_orden: string | null
          p_filas: Json | null
        }
        Returns: Json
      }
      cargar_guia_remision: {
        Args: {
          p_id: string | null
          p_compra: string | null
          p_numero: string | null
          p_fecha: string | null
          p_nombre_archivo: string | null
        }
        Returns: string
      }
      cerrar_aviso_dxf_sin_archivos: {
        Args: {
          p_envio: string | null
        }
        Returns: null
      }
      cerrar_avisos_cumplidos: {
        Args: {
          p_tabla: string | null
          p_id: string | null
        }
        Returns: number
      }
      cerrar_costeo_codigo: {
        Args: {
          p_codigo: string | null
          p_observacion?: string | null
        }
        Returns: string
      }
      cerrar_costo_ot: {
        Args: {
          p_orden: string | null
          p_nota?: string | null
        }
        Returns: string
      }
      cerrar_dia_caja: {
        Args: {
          p_id: string | null
          p_caja_id: string | null
          p_fecha: string | null
          p_saldo_banco: number | null
          p_observaciones: string | null
          p_captura_ruta: string | null
        }
        Returns: string
      }
      cerrar_planilla: {
        Args: {
          p_planilla: string | null
        }
        Returns: string
      }
      cerrar_salida_con_formato: {
        Args: {
          p_id: string | null
          p_ruta: string | null
        }
        Returns: string
      }
      cierres_caja_reabiertos: {
        Args: {
          p_fecha: string | null
        }
        Returns: {
          id: string | null
          caja_id: string | null
          saldo_final: number | null
          saldo_banco: number | null
          cerrado_por: string | null
          creado_en: string | null
          anulado_por: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
        }[]
      }
      cifrar_clave: {
        Args: {
          p_clave: string | null
        }
        Returns: string
      }
      clave_nombre_planilla: {
        Args: {
          p_nombre: string | null
        }
        Returns: string
      }
      clave_numero_comprobante: {
        Args: {
          p_numero: string | null
        }
        Returns: string
      }
      clave_proveedor: {
        Args: {
          p_texto: string | null
        }
        Returns: string
      }
      clientes_de_cotizaciones: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          cotizacion_id: string | null
          cliente: string | null
        }[]
      }
      clientes_historial: {
        Args: {
          p_desde?: string | null
          p_hasta?: string | null
          p_clientes?: string[] | null
        }
        Returns: {
          cliente_id: string | null
          unidades_en_fabricacion: number | null
          unidades_entregadas: number | null
          unidades_total: number | null
          unidades_en_el_periodo: number | null
          unidades_recientes: number | null
          garantias: number | null
          cotizaciones: number | null
          primer_vinculo: string | null
          ultima_compra: string | null
          clasificacion: string | null
        }[]
      }
      codigo_de_costeo_de_la_ot: {
        Args: {
          p_tipo_trabajo: string | null
          p_numero: string | null
          p_codigo_unidad: string | null
        }
        Returns: string
      }
      codigo_de_la_ot: {
        Args: {
          p_numero: string | null
        }
        Returns: string
      }
      codigo_de_la_unidad_de_cotizacion: {
        Args: {
          p_cotizacion: string | null
          p_unidad: number | null
        }
        Returns: string
      }
      codigo_en_la_direccion: {
        Args: {
          p_codigo: string | null
        }
        Returns: string
      }
      codigo_interno_actividades: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          clave: string | null
          area: string | null
          descripcion: string | null
          tipo: string | null
          cuenta: string | null
          avance: number | null
          ultima_fecha: string | null
          reportes: number | null
          historial: Json | null
        }[]
      }
      codigo_interno_actividades_estado: {
        Args: {
          p_codigo: string | null
          p_sin?: string | null
          p_hasta?: string | null
          p_antes_de?: string | null
        }
        Returns: {
          clave: string | null
          actividad_id: string | null
          codigo: string | null
          area_id: string | null
          descripcion: string | null
          plano_id: string | null
          subcontrato_id: string | null
          avance: number | null
          ultima_fecha: string | null
          primera_fecha: string | null
          reportes: number | null
        }[]
      }
      codigo_interno_avance: {
        Args: {
          p_codigo?: string | null
        }
        Returns: {
          codigo: string | null
          reporte_id: string | null
          fecha: string | null
          asunto: string | null
          area: string | null
          estado: string | null
          creado_en: string | null
          personal_general: boolean | null
          horas_reporte: number | null
          trabajo_orden: number | null
          trabajo: string | null
          avance: number | null
          horas: number | null
          personas: number | null
        }[]
      }
      codigo_interno_avance_calculado: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          codigo: string | null
          peso: number | null
          de_planos: number | null
          resto: number | null
          resto_por: string | null
          etapas: number | null
          etapas_terminadas: number | null
          trabajos: number | null
          trabajos_terminados: number | null
          ultimo_reporte: string | null
        }[]
      }
      codigo_interno_avance_partes: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          peso: number | null
          de_planos: number | null
          resto: number | null
          resto_por: string | null
        }[]
      }
      codigo_interno_avance_planos: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          plano_id: string | null
          codigo: string | null
          numero: string | null
          nombre: string | null
          area: string | null
          peso: number | null
          avance: number | null
          aporte: number | null
          por_etapa: boolean | null
          ultima_fecha: string | null
          reportes: number | null
        }[]
      }
      codigo_interno_avance_planos_calculado: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          plano_id: string | null
          codigo: string | null
          numero: string | null
          nombre: string | null
          area_id: string | null
          area: string | null
          peso: number | null
          avance: number | null
          aporte: number | null
          por_etapa: boolean | null
          ultima_fecha: string | null
          reportes: number | null
        }[]
      }
      codigo_interno_cambio_de_servicios: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          orden_servicio_id: string | null
          dia: string | null
          registrado_el: string | null
          emitida_el: string | null
          monto_pen: number | null
          origen: string | null
        }[]
      }
      codigo_interno_compra_por_insumo: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          pedido_id: string | null
          puesto_id: string | null
          cantidad: number | null
        }[]
      }
      codigo_interno_compras: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          id: string | null
          numero: string | null
          fecha: string | null
          proveedor: string | null
          aprobacion: string | null
          recojo: string | null
          entregado_almacen_en: string | null
          validaciones: string[] | null
          moneda: string | null
          monto: number | null
          lineas: number | null
          sin_precio: number | null
          requerimientos: string | null
        }[]
      }
      codigo_interno_costeo: {
        Args: {
          p_codigo?: string | null
        }
        Returns: {
          codigo: string | null
          fuente: string | null
          fecha: string | null
          concepto: string | null
          detalle: string | null
          cantidad: number | null
          unidad: string | null
          horas: number | null
          precio_unitario: number | null
          moneda: string | null
          monto: number | null
          sin_precio: number | null
          documento: string | null
          referencia_id: string | null
        }[]
      }
      codigo_interno_de_cotizacion: {
        Args: {
          p_cotizacion: string | null
        }
        Returns: string
      }
      codigo_interno_de_cotizacion_desde: {
        Args: {
          p_cotizacion: string | null
        }
        Returns: string
      }
      codigo_interno_de_ot_desde: {
        Args: {
          p_orden: string | null
        }
        Returns: string
      }
      codigo_interno_documentos: {
        Args: {
          p_codigo?: string | null
        }
        Returns: {
          codigo: string | null
          tipo: string | null
          id: string | null
          numero: string | null
          fecha: string | null
          estado: string | null
          detalle: string | null
        }[]
      }
      codigo_interno_etapas: {
        Args: {
          p_codigo?: string | null
        }
        Returns: {
          id: string | null
          codigo: string | null
          orden: number | null
          nombre: string | null
          area_id: string | null
          area: string | null
          area_codigo: string | null
          inicio_plan: string | null
          fin_plan: string | null
          inicio_real: string | null
          fin_real: string | null
          nota: string | null
          actualizado_en: string | null
          reportes: number | null
          primer_reporte: string | null
          ultimo_reporte: string | null
          avance_reportado: number | null
        }[]
      }
      codigo_interno_etapas_calculado: {
        Args: {
          p_codigo?: string | null
        }
        Returns: {
          id: string | null
          codigo: string | null
          orden: number | null
          nombre: string | null
          area_id: string | null
          area: string | null
          area_codigo: string | null
          inicio_plan: string | null
          fin_plan: string | null
          inicio_real: string | null
          fin_real: string | null
          nota: string | null
          actualizado_en: string | null
          reportes: number | null
          primer_reporte: string | null
          ultimo_reporte: string | null
          avance_reportado: number | null
        }[]
      }
      codigo_interno_etapas_por_cerrar: {
        Args: {
          p_codigo: string | null
        }
        Returns: string
      }
      codigo_interno_gasto: {
        Args: {
          p_codigo?: string | null
        }
        Returns: {
          codigo: string | null
          fuente: string | null
          fecha: string | null
          concepto: string | null
          detalle: string | null
          cantidad: number | null
          unidad: string | null
          horas: number | null
          precio_unitario: number | null
          moneda: string | null
          monto: number | null
          sin_precio: number | null
          documento: string | null
          referencia_id: string | null
        }[]
      }
      codigo_interno_lineas: {
        Args: {
          p_codigo: string | null
          p_mano_obra: boolean | null
        }
        Returns: {
          codigo: string | null
          fuente: string | null
          fecha: string | null
          concepto: string | null
          detalle: string | null
          cantidad: number | null
          unidad: string | null
          horas: number | null
          precio_unitario: number | null
          moneda: string | null
          monto: number | null
          sin_precio: number | null
          documento: string | null
          referencia_id: string | null
        }[]
      }
      codigo_interno_lineas_caja: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          codigo: string | null
          fuente: string | null
          fecha: string | null
          concepto: string | null
          detalle: string | null
          cantidad: number | null
          unidad: string | null
          horas: number | null
          precio_unitario: number | null
          moneda: string | null
          monto: number | null
          sin_precio: number | null
          documento: string | null
          referencia_id: string | null
        }[]
      }
      codigo_interno_lineas_compra_area: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          codigo: string | null
          fuente: string | null
          fecha: string | null
          concepto: string | null
          detalle: string | null
          cantidad: number | null
          unidad: string | null
          horas: number | null
          precio_unitario: number | null
          moneda: string | null
          monto: number | null
          sin_precio: number | null
          documento: string | null
          referencia_id: string | null
        }[]
      }
      codigo_interno_lineas_gastos_ot: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          codigo: string | null
          fuente: string | null
          fecha: string | null
          concepto: string | null
          detalle: string | null
          cantidad: number | null
          unidad: string | null
          horas: number | null
          precio_unitario: number | null
          moneda: string | null
          monto: number | null
          sin_precio: number | null
          documento: string | null
          referencia_id: string | null
        }[]
      }
      codigo_interno_lineas_igv_de_parte: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          codigo: string | null
          fuente: string | null
          fecha: string | null
          concepto: string | null
          detalle: string | null
          cantidad: number | null
          unidad: string | null
          horas: number | null
          precio_unitario: number | null
          moneda: string | null
          monto: number | null
          sin_precio: number | null
          documento: string | null
          referencia_id: string | null
        }[]
      }
      codigo_interno_lineas_nota_credito: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          codigo: string | null
          fuente: string | null
          fecha: string | null
          concepto: string | null
          detalle: string | null
          cantidad: number | null
          unidad: string | null
          horas: number | null
          precio_unitario: number | null
          moneda: string | null
          monto: number | null
          sin_precio: number | null
          documento: string | null
          referencia_id: string | null
        }[]
      }
      codigo_interno_lineas_planilla: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          codigo: string | null
          fuente: string | null
          fecha: string | null
          concepto: string | null
          detalle: string | null
          cantidad: number | null
          unidad: string | null
          horas: number | null
          precio_unitario: number | null
          moneda: string | null
          monto: number | null
          sin_precio: number | null
          documento: string | null
          referencia_id: string | null
        }[]
      }
      codigo_interno_lineas_recargo: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          codigo: string | null
          fuente: string | null
          fecha: string | null
          concepto: string | null
          detalle: string | null
          cantidad: number | null
          unidad: string | null
          horas: number | null
          precio_unitario: number | null
          moneda: string | null
          monto: number | null
          sin_precio: number | null
          documento: string | null
          referencia_id: string | null
        }[]
      }
      codigo_interno_lineas_servicio: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          codigo: string | null
          fuente: string | null
          fecha: string | null
          concepto: string | null
          detalle: string | null
          cantidad: number | null
          unidad: string | null
          horas: number | null
          precio_unitario: number | null
          moneda: string | null
          monto: number | null
          sin_precio: number | null
          documento: string | null
          referencia_id: string | null
        }[]
      }
      codigo_interno_lineas_subcontrato: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          codigo: string | null
          fuente: string | null
          fecha: string | null
          concepto: string | null
          detalle: string | null
          cantidad: number | null
          unidad: string | null
          horas: number | null
          precio_unitario: number | null
          moneda: string | null
          monto: number | null
          sin_precio: number | null
          documento: string | null
          referencia_id: string | null
        }[]
      }
      codigo_interno_lo_pedido: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          requerimiento_id: string | null
          numero: string | null
          estado: string | null
          area: string | null
          fecha: string | null
          item: number | null
          descripcion: string | null
          cantidad: number | null
          unidad: string | null
        }[]
      }
      codigo_interno_lo_que_falta_cerrar: {
        Args: {
          p_codigo: string | null
        }
        Returns: string
      }
      codigo_interno_lo_vendido: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          cotizacion_id: string | null
          numero: string | null
          moneda: string | null
          monto_venta: number | null
          incluye_igv: boolean | null
          facturas: number | null
          facturado_en_su_moneda: number | null
          en_otra_moneda: boolean | null
        }[]
      }
      codigo_interno_materiales: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          id: string | null
          material_id: string | null
          material_codigo: string | null
          material: string | null
          unidad: string | null
          cantidad: number | null
          plano_id: string | null
          plano: string | null
          plano_anulado: boolean | null
          observacion: string | null
          creado_en: string | null
          actualizado_en: string | null
        }[]
      }
      codigo_interno_materiales_comparados: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          material_id: string | null
          material_codigo: string | null
          material: string | null
          unidad: string | null
          disenado: number | null
          comprado: number | null
          salido: number | null
          en_la_lista: boolean | null
          pedido: number | null
        }[]
      }
      codigo_interno_personal: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          trabajador_id: string | null
          nombre: string | null
          cargo: string | null
          horas: number | null
          horas_sin_costo: number | null
          dias: number | null
          primer_dia: string | null
          ultimo_dia: string | null
        }[]
      }
      codigo_interno_planos: {
        Args: {
          p_codigo?: string | null
        }
        Returns: {
          id: string | null
          codigo: string | null
          numero: string | null
          nombre: string | null
          area_id: string | null
          area: string | null
          area_codigo: string | null
          observacion: string | null
          creado_en: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          revisiones: number | null
          revision_id: string | null
          revision: number | null
          nombre_archivo: string | null
          tamano_bytes: number | null
          cambios: string | null
          subido_en: string | null
          recibido_en: string | null
          recibido_por_area: string | null
        }[]
      }
      codigo_interno_recorrido: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          cotizacion_id: string | null
          cotizacion_numero: string | null
          cotizacion_estado: string | null
          cotizacion_fecha: string | null
          cotizaciones: number | null
          ot_id: string | null
          ot_numero: string | null
          ot_estado: string | null
          ot_tipo: string | null
          ot_del_taller: boolean | null
          ot_entregada_el: string | null
          ordenes: number | null
          cotizacion_unidad: number | null
          cotizacion_unidades: number | null
        }[]
      }
      codigo_interno_reemplazos_de_material: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          pedido_id: string | null
          puesto_id: string | null
          cantidad: number | null
        }[]
      }
      codigo_interno_reparto_a_todos: {
        Args: Record<PropertyKey, never>
        Returns: {
          periodo: string | null
          codigo: string | null
          salidas: number | null
          monto_pen: number | null
          monto_usd: number | null
          sin_precio: number | null
        }[]
      }
      codigo_interno_resto_por_area_calculado: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          codigo: string | null
          area_id: string | null
          avance: number | null
        }[]
      }
      codigo_interno_terminado_el: {
        Args: {
          p_codigo: string | null
        }
        Returns: string
      }
      codigo_interno_tiene_etapas: {
        Args: {
          p_codigo: string | null
        }
        Returns: boolean
      }
      codigo_interno_tomado: {
        Args: {
          p_codigo: string | null
          p_cotizacion: string | null
          p_desde: string | null
        }
        Returns: {
          tomado_por: string | null
          de_esta_cotizacion: boolean | null
          le_quedan_unidades: boolean | null
          siguiente: number | null
        }[]
      }
      codigo_plano_historial: {
        Args: {
          p_plano: string | null
        }
        Returns: {
          id: string | null
          revision: number | null
          nombre_archivo: string | null
          tamano_bytes: number | null
          cambios: string | null
          subido_en: string | null
          recibido_en: string | null
          recibido_por_area: string | null
        }[]
      }
      codigo_sin_metrado: {
        Args: {
          p_codigo: string | null
        }
        Returns: boolean
      }
      codigo_termino_calculado: {
        Args: {
          p_codigo?: string | null
        }
        Returns: {
          codigo: string | null
          termino: string | null
        }[]
      }
      codigos_internos_avance: {
        Args: {
          p_codigo?: string | null
        }
        Returns: {
          codigo: string | null
          avance: number | null
          fuente: string | null
          etapas: number | null
          etapas_terminadas: number | null
          trabajos: number | null
          trabajos_terminados: number | null
          ultimo_reporte: string | null
        }[]
      }
      codigos_internos_compras_area: {
        Args: Record<PropertyKey, never>
        Returns: {
          codigo: string | null
          compras: number | null
          pen: number | null
          usd: number | null
          ajustes: number | null
          en_dolares: number | null
          por_aprobar: number | null
          por_aprobar_pen: number | null
          por_aprobar_usd: number | null
        }[]
      }
      codigos_internos_con_imagen: {
        Args: Record<PropertyKey, never>
        Returns: {
          codigo: string | null
          placa: string | null
          vehiculo: string | null
          carroceria: string | null
          cliente: string | null
          registrada: boolean | null
          imagen_id: string | null
          imagen_ruta: string | null
          imagen_en: string | null
          imagen_de: string | null
          con_pdf: boolean | null
        }[]
      }
      codigos_internos_costo: {
        Args: {
          p_codigo?: string | null
        }
        Returns: {
          codigo: string | null
          mano_obra: number | null
          recargo_extras: number | null
          gastos_mes_pen: number | null
          gastos_mes_usd: number | null
          caja_pen: number | null
          caja_usd: number | null
          egresos_caja: number | null
          gastos_ot_pen: number | null
          gastos_ot_usd: number | null
          merma_pen: number | null
          merma_usd: number | null
          costo_pen: number | null
          usd_sin_cambio: number | null
          lineas_sin_cambio: number | null
          usd_al_cambio: number | null
          usd_en_soles: number | null
          materiales_sin_precio: number | null
          horas_sin_costo: number | null
          cotizaciones: number | null
          moneda_venta: string | null
          precio_venta_pen: number | null
          precio_venta_usd: number | null
          venta_sin_igv_confirmado: number | null
          venta_sin_cambio: number | null
          precio_neto_pen: number | null
          margen_pen: number | null
          margen_pct: number | null
          presupuesto_pen: number | null
          presupuesto_fijado: boolean | null
          consumido_pct: number | null
          semaforo: string | null
          entregada_el: string | null
          cierre_id: string | null
          cerrado_en: string | null
          cerrado_por: string | null
          costo_cerrado_pen: number | null
          margen_cerrado_pen: number | null
          margen_cerrado_pct: number | null
        }[]
      }
      codigos_internos_costo_calculado: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          codigo: string | null
          mano_obra: number | null
          recargo_extras: number | null
          gastos_mes_pen: number | null
          gastos_mes_usd: number | null
          caja_pen: number | null
          caja_usd: number | null
          egresos_caja: number | null
          gastos_ot_pen: number | null
          gastos_ot_usd: number | null
          merma_pen: number | null
          merma_usd: number | null
          costo_pen: number | null
          usd_sin_cambio: number | null
          lineas_sin_cambio: number | null
          usd_al_cambio: number | null
          usd_en_soles: number | null
          materiales_sin_precio: number | null
          horas_sin_costo: number | null
          cotizaciones: number | null
          moneda_venta: string | null
          precio_venta_pen: number | null
          precio_venta_usd: number | null
          venta_sin_igv_confirmado: number | null
          venta_sin_cambio: number | null
          precio_neto_pen: number | null
          margen_pen: number | null
          margen_pct: number | null
          presupuesto_pen: number | null
          presupuesto_fijado: boolean | null
          consumido_pct: number | null
          semaforo: string | null
          entregada_el: string | null
          cierre_id: string | null
          cerrado_en: string | null
          cerrado_por: string | null
          costo_cerrado_pen: number | null
          margen_cerrado_pen: number | null
          margen_cerrado_pct: number | null
        }[]
      }
      codigos_internos_de_diseno: {
        Args: Record<PropertyKey, never>
        Returns: {
          codigo: string | null
          unidad: string | null
          planos: number | null
          planos_por_recibir: number | null
          materiales: number | null
          etapas: number | null
          etapas_terminadas: number | null
          etapas_vencidas: number | null
          etapa_actual: string | null
          etapa_actual_area: string | null
          etapa_actual_fin: string | null
          ultimo_cambio: string | null
        }[]
      }
      codigos_internos_gasto: {
        Args: Record<PropertyKey, never>
        Returns: {
          codigo: string | null
          requerimientos: number | null
          compras: number | null
          salidas: number | null
          ultima_actividad: string | null
          materiales_pen: number | null
          materiales_usd: number | null
          materiales_sin_precio: number | null
          compras_pen: number | null
          compras_usd: number | null
          compras_sin_precio: number | null
        }[]
      }
      codigos_internos_lista: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      codigos_internos_mano_obra_subcontratada: {
        Args: Record<PropertyKey, never>
        Returns: {
          codigo: string | null
          subcontratos: number | null
          recibos: number | null
          pen: number | null
          usd: number | null
          pagado_pen: number | null
          pagado_usd: number | null
          por_pagar: number | null
          por_pagar_pen: number | null
          por_pagar_usd: number | null
          por_recibir: number | null
          por_recibir_pen: number | null
          por_recibir_usd: number | null
        }[]
      }
      codigos_internos_para_elegir: {
        Args: Record<PropertyKey, never>
        Returns: {
          codigo: string | null
          unidad: string | null
          cerrado: boolean | null
          registrada: boolean | null
        }[]
      }
      codigos_internos_resumen: {
        Args: Record<PropertyKey, never>
        Returns: {
          codigo: string | null
          requerimientos: number | null
          compras: number | null
          salidas: number | null
          reportes: number | null
          vehiculos: number | null
          unidades: number | null
          ordenes: number | null
          ultima_actividad: string | null
          ultimo_reporte: string | null
          trabajos: number | null
          trabajos_terminados: number | null
          avance_medio: number | null
          horas: number | null
          horas_sin_costo: number | null
          mano_obra: number | null
          materiales_pen: number | null
          materiales_usd: number | null
          materiales_sin_precio: number | null
          compras_pen: number | null
          compras_usd: number | null
          compras_sin_precio: number | null
        }[]
      }
      codigos_internos_servicios: {
        Args: Record<PropertyKey, never>
        Returns: {
          codigo: string | null
          servicios: number | null
          servicios_pen: number | null
          servicios_usd: number | null
          por_aprobar: number | null
          por_aprobar_pen: number | null
          por_aprobar_usd: number | null
        }[]
      }
      codigos_internos_subcontratos: {
        Args: Record<PropertyKey, never>
        Returns: {
          codigo: string | null
          recibos: number | null
          subcontratos_pen: number | null
          subcontratos_usd: number | null
          por_pagar: number | null
          por_pagar_pen: number | null
          por_pagar_usd: number | null
        }[]
      }
      codigos_internos_sugeridos: {
        Args: {
          p_cotizaciones: string[] | null
        }
        Returns: {
          cotizacion: string | null
          sugerido: string | null
          inicio: string | null
          anio: string | null
          siguiente: number | null
          de_donde: string | null
          anterior: string | null
          calculado_en: string | null
        }[]
      }
      codigos_pausados_de_mi_area: {
        Args: Record<PropertyKey, never>
        Returns: {
          codigo: string | null
        }[]
      }
      codigos_por_facturar: {
        Args: {
          p_cotizacion: string | null
        }
        Returns: {
          codigo: string | null
          unidad: number | null
        }[]
      }
      codigos_que_llevan_imagen: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      como_quedo_lo_observado: {
        Args: {
          p_detalle: string | null
          p_dejado: number | null
          p_validado: number | null
        }
        Returns: string
      }
      como_se_cerro_la_compra: {
        Args: {
          p_compra: string | null
        }
        Returns: string
      }
      como_se_escribe_el_codigo: {
        Args: {
          p_codigo: string | null
          p_orden?: string | null
        }
        Returns: string
      }
      completar_cuenta_acceso: {
        Args: {
          p_cuenta: string | null
        }
        Returns: null
      }
      completar_monto_pen_de_compras: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      completar_monto_pen_de_servicios: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      completar_y_validar_pedido: {
        Args: {
          p_id: string | null
          p_area_id: string | null
          p_justificacion: string | null
          p_fecha_requerida: string | null
          p_nota: string | null
        }
        Returns: string
      }
      compra_a_cuenta_viva: {
        Args: {
          p_compra: string | null
        }
        Returns: boolean
      }
      compra_cerrada_sin_nada: {
        Args: {
          p_compra: string | null
        }
        Returns: boolean
      }
      compra_con_factura_registrada: {
        Args: {
          p_compra: string | null
        }
        Returns: boolean
      }
      compra_con_lo_que_alcanza: {
        Args: {
          p_lineas: Json | null
        }
        Returns: Json
      }
      compra_facturada_entera: {
        Args: {
          p_compra: string | null
        }
        Returns: boolean
      }
      compra_no_espera_factura: {
        Args: {
          p_compra: string | null
        }
        Returns: boolean
      }
      compra_pagada_fuera_de_la_factura: {
        Args: {
          p_factura: string | null
        }
        Returns: {
          orden_compra_id: string | null
          compra: string | null
          total: number | null
          moneda: string | null
        }[]
      }
      compra_paso_su_primera_fecha: {
        Args: {
          p_tipo: string | null
          p_documento: string | null
        }
        Returns: boolean
      }
      compra_sin_nada_que_pagar: {
        Args: {
          p_compra: string | null
        }
        Returns: boolean
      }
      compra_solo_su_rqa: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      compra_tiene_comprobante: {
        Args: {
          p_compra: string | null
        }
        Returns: boolean
      }
      compra_ya_empezo_a_llegar: {
        Args: {
          p_compra: string | null
        }
        Returns: boolean
      }
      compras_a_cuenta_del_ruc: {
        Args: {
          p_ruc: string | null
          p_moneda: string | null
        }
        Returns: string[]
      }
      compras_con_boleta_por_pagar: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          numero: string | null
          referencia: string | null
          proveedor_id: string | null
          proveedor: string | null
          proveedor_documento: string | null
          codigo_interno: string | null
          moneda: string | null
          total: number | null
          sin_precio: boolean | null
          condicion_pago: string | null
          dias_credito: number | null
          creado_en: string | null
          vence: string | null
          recojo: string | null
          pagado: number | null
          cancelada: boolean | null
          ultimo_pago: string | null
          comprobante_en_camino: string | null
          comprobante_en_camino_origen: string | null
          comprobante_en_camino_bucket: string | null
          comprobante_en_camino_ruta: string | null
          comprobante_en_camino_alcanza: boolean | null
          estuvo_en_factura: string | null
          factura: string | null
          factura_id: string | null
          factura_saldo: number | null
          aplicado: number | null
          de_mas: number | null
          otra_moneda: boolean | null
          devuelto: number | null
          sin_tomar: number | null
          otra_factura_id: string | null
          otra_factura: string | null
          otra_saldo: number | null
          a_mano: number | null
          a_otras: number | null
          a_otras_facturas: string | null
          entera: boolean | null
          pago_que_cancela: string | null
          sin_completar: boolean | null
          facturado: number | null
          sin_completar_al_anular: Json | null
        }[]
      }
      compras_con_factura_sin_registrar: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          numero: string | null
          referencia: string | null
          proveedor_id: string | null
          proveedor: string | null
          proveedor_documento: string | null
          codigo_interno: string | null
          moneda: string | null
          total: number | null
          sin_precio: boolean | null
          condicion_pago: string | null
          dias_credito: number | null
          creado_en: string | null
          aprobado_en: string | null
          pagado: number | null
          cancelada: boolean | null
          ultimo_pago: string | null
          factura_anexada: string | null
          siguio_puesto: string | null
          siguio_motivo: string | null
          siguio_en: string | null
          facturas_parciales: string | null
          tomado: number | null
          facturado: number | null
          por_pagar: number | null
          factura_otra_moneda: string | null
          parciales_deben: number | null
          factura_comun: string | null
          factura_comun_id: string | null
        }[]
      }
      compras_de_la_factura: {
        Args: {
          p_factura: string | null
        }
        Returns: string[]
      }
      compras_de_mi_area: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          numero: string | null
          referencia: string | null
          proveedor: string | null
          motivo: string | null
          codigo_interno: string | null
          moneda: string | null
          con_factura: boolean | null
          total: number | null
          aprobacion: string | null
          motivo_rechazo: string | null
          motivo_anulacion: string | null
          creado_en: string | null
          emisor: string | null
          aprobado_en: string | null
          recibida_en: string | null
          receptor: string | null
          comprobantes: number | null
          factura_registrada: boolean | null
          pagada: boolean | null
          area: string | null
        }[]
      }
      compras_del_area_del_codigo: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          id: string | null
          area: string | null
          recibida_en: string | null
        }[]
      }
      compras_del_cierre: {
        Args: {
          p_compras: string[] | null
        }
        Returns: string[]
      }
      compras_devueltas_sin_reponer: {
        Args: Record<PropertyKey, never>
        Returns: {
          detalle_id: string | null
          cantidad: number | null
          hasta: string | null
        }[]
      }
      compras_en_gestion: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          numero: string | null
          referencia: string | null
          origen: string | null
          proveedor: string | null
          proveedor_documento: string | null
          proveedor_direccion: string | null
          proveedor_telefono: string | null
          proveedor_contacto: string | null
          codigo_interno: string | null
          con_factura: boolean | null
          comprobante_adjunto: boolean | null
          recojo: string | null
          pedido_en: string | null
          en_recojo_en: string | null
          recogido_en: string | null
          dejado_en: string | null
          fecha_estimada: string | null
          creado_en: string | null
          ordenes: string[] | null
          requerimientos: string[] | null
          lineas: Json | null
          en_lista: boolean | null
          lugar: number | null
          peso_kg: number | null
          programado_en: string | null
          guia_id: string | null
          guia_numero: string | null
          guia_fecha: string | null
          guia_nombre_archivo: string | null
          guia_cargada_en: string | null
          guias_anuladas: number | null
        }[]
      }
      compras_facturadas: {
        Args: {
          p_ids: string[] | null
          p_sin: string | null
        }
        Returns: {
          orden_compra_id: string | null
          total: number | null
          facturado: number | null
          completa: boolean | null
          facturas: Json | null
        }[]
      }
      compras_para_aprobar: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          referencia: string | null
          proveedor: string | null
          proveedor_documento: string | null
          moneda: string | null
          monto: number | null
          monto_pen: number | null
          condicion_pago: string | null
          dias_credito: number | null
          fecha_estimada: string | null
          aprobacion: string | null
          pedida_en: string | null
          creado_en: string | null
          emitida_por: string | null
          decidida_por: string | null
          decidida_en: string | null
          motivo_rechazo: string | null
          ordenes: string[] | null
          lineas: Json | null
        }[]
      }
      compras_para_recojo: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          numero: string | null
          referencia: string | null
          origen: string | null
          proveedor: string | null
          proveedor_documento: string | null
          proveedor_direccion: string | null
          proveedor_telefono: string | null
          proveedor_contacto: string | null
          recojo: string | null
          pedido_en: string | null
          recogido_en: string | null
          dejado_en: string | null
          fecha_estimada: string | null
          ordenes: string[] | null
          lineas: Json | null
        }[]
      }
      compras_que_aceptan_motivo: {
        Args: {
          p_tipo: string | null
          p_ids: string[] | null
        }
        Returns: {
          documento: string | null
        }[]
      }
      compras_que_llegaron_incompletas: {
        Args: Record<PropertyKey, never>
        Returns: {
          linea: string | null
          orden_compra_id: string | null
          compra: string | null
          proveedor: string | null
          material: string | null
          unidad: string | null
          comprado: number | null
          falta: number | null
          para: string | null
          nota_almacen: string | null
          ultima_llegada: string | null
          de_requerimiento: boolean | null
          por_comprar: string | null
        }[]
      }
      compras_que_pasaron_su_primera_fecha: {
        Args: {
          p_tipo: string | null
          p_ids: string[] | null
        }
        Returns: string[]
      }
      compras_que_se_pueden_anular: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          numero: string | null
          proveedor: string | null
          moneda: string | null
          monto: number | null
          con_factura: boolean | null
          aprobacion: string | null
          aprobado_en: string | null
          creado_en: string | null
          recojo: string | null
          ordenes: string[] | null
          codigos: string[] | null
          impide: string | null
        }[]
      }
      compras_que_ven_la_factura: {
        Args: {
          p_factura: string | null
        }
        Returns: {
          orden_compra_id: string | null
        }[]
      }
      compras_sin_factura: {
        Args: Record<PropertyKey, never>
        Returns: {
          orden_compra_id: string | null
          numero: string | null
          proveedor: string | null
          referencia: string | null
          moneda: string | null
          total: number | null
          sin_precio: boolean | null
          condicion_pago: string | null
          numero_ot: string | null
          creado_en: string | null
          en_borrador: boolean | null
          orden_id: string | null
        }[]
      }
      compras_sin_revision_de_stock: {
        Args: {
          p_compras: string[] | null
        }
        Returns: {
          compra: string | null
          requerimiento: string | null
          estado: string | null
          revisado_tarde: boolean | null
          tenia: string | null
        }[]
      }
      comprobante_de_gasto_anotado: {
        Args: {
          p_ruta: string | null
        }
        Returns: boolean
      }
      comprobante_de_gasto_del_mes_anotado: {
        Args: {
          p_ruta: string | null
        }
        Returns: boolean
      }
      comprobante_en_camino: {
        Args: {
          p_compra: string | null
        }
        Returns: {
          numero: string | null
          origen: string | null
          bucket: string | null
          ruta: string | null
          documento_id: string | null
          alcanza: boolean | null
        }[]
      }
      con_punto_final: {
        Args: {
          p_texto: string | null
        }
        Returns: string
      }
      conciliar_pago_directo: {
        Args: {
          p_compras: string[] | null
        }
        Returns: null
      }
      confirmar_igv_cotizacion: {
        Args: {
          p_cotizacion: string | null
          p_incluye_igv: boolean | null
        }
        Returns: null
      }
      confirmar_pago_de_la_boleta: {
        Args: {
          p_compra: string | null
          p_ya_pagada: boolean | null
          p_fecha: string | null
          p_monto: number | null
          p_nota: string | null
        }
        Returns: string
      }
      confirmar_persona_por_confirmar: {
        Args: {
          p_persona: string | null
          p_trabajador: string | null
        }
        Returns: {
          marcas_pasadas: number | null
          lineas_pasadas: number | null
          ya_estaban: number | null
          no_pasaron: number | null
          repetida: boolean | null
        }[]
      }
      confirmar_salida_porteria: {
        Args: {
          p_entrega: string | null
        }
        Returns: null
      }
      confirmar_unidad_del_material: {
        Args: {
          p_material: string | null
          p_unidad: string | null
        }
        Returns: null
      }
      control_de_compras_almacen: {
        Args: {
          p_desde: string | null
          p_hasta: string | null
        }
        Returns: {
          tipo: string | null
          id: string | null
          numero: string | null
          referencia: string | null
          fecha: string | null
          descripcion: string | null
          proveedor: string | null
          destino: string | null
          moneda: string | null
          total: number | null
          peso_kg: number | null
          aprobacion: string | null
          material: string | null
          material_en: string | null
          factura_numero: string | null
          factura_recibida_en: string | null
          guia_numero: string | null
          guia_recibida_en: string | null
          observacion: string | null
          recibio: string | null
          recepcion_actualizada_en: string | null
          comprobante_registrado: string | null
          facturas: string[] | null
          sin_comprobante_en: string | null
          llegada: string | null
          facturas_sin_registrar: string[] | null
        }[]
      }
      control_documental_de_servicios: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          orden_servicio_id: string | null
          tiene_cuenta: boolean | null
          aprobada: string | null
          conformidad: string | null
          comprobante: string | null
          guia: string | null
          informe: string | null
          detraccion: string | null
        }[]
      }
      correccion_de_la_ficha_guardada: {
        Args: {
          p_orden: string | null
          p_version: number | null
          p_motivo: string | null
          p_ficha: Json | null
          p_accesorios: Json | null
        }
        Returns: string
      }
      corregir_factura_compra: {
        Args: {
          p_correccion: string | null
          p_id: string | null
          p_motivo: string | null
          p_justificante: string | null
          p_nombre: string | null
          p_cambios: Json | null
        }
        Returns: string
      }
      corregir_fecha_esperada: {
        Args: {
          p_id: string | null
          p_tipo: string | null
          p_documento: string | null
          p_fecha: string | null
          p_motivo: string | null
          p_nota: string | null
        }
        Returns: string
      }
      corregir_ficha_de_la_ot: {
        Args: {
          p_orden: string | null
          p_version: number | null
          p_motivo: string | null
          p_ficha: Json | null
          p_accesorios: Json | null
          p_ruta_pdf: string | null
          p_nombre_pdf: string | null
          p_tamano_pdf: number | null
        }
        Returns: number
      }
      corregir_orden_compra: {
        Args: {
          p_correccion: string | null
          p_id: string | null
          p_motivo: string | null
          p_justificante: string | null
          p_nombre: string | null
          p_cambios: Json | null
        }
        Returns: string
      }
      corregir_orden_servicio: {
        Args: {
          p_id: string | null
          p_codigo_interno: string | null
          p_detraccion: string | null
          p_motivo_detraccion: string | null
          p_lleva_igv: boolean | null
        }
        Returns: string
      }
      corregir_requerimiento: {
        Args: {
          p_correccion: string | null
          p_id: string | null
          p_motivo: string | null
          p_justificante: string | null
          p_nombre: string | null
          p_cambios: Json | null
        }
        Returns: string
      }
      corregir_subcontrato: {
        Args: {
          p_id: string | null
          p_codigo_interno: string | null
          p_descripcion: string | null
          p_monto: number | null
          p_fecha_inicio: string | null
          p_fecha_fin: string | null
          p_area: string | null
        }
        Returns: string
      }
      costeo_lo_que_falta_calculado: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          orden: number | null
          area: string | null
          que: string | null
          paso: string | null
          desde: string | null
        }[]
      }
      costeo_ot_en_soles: {
        Args: {
          p_orden: string | null
        }
        Returns: {
          fuente: string | null
          fecha: string | null
          concepto: string | null
          moneda: string | null
          monto: number | null
          tipo_cambio: number | null
          monto_pen: number | null
        }[]
      }
      costeos_por_cerrar: {
        Args: Record<PropertyKey, never>
        Returns: {
          codigo: string | null
          ot_numero: string | null
          ot_estado: string | null
          desde: string | null
          orden: number | null
          area: string | null
          que: string | null
          paso: string | null
        }[]
      }
      cotizacion_aprobada_de_la_ot: {
        Args: {
          p_orden: string | null
        }
        Returns: {
          cotizacion_id: string | null
          numero: string | null
          version: number | null
          aprobada_en: string | null
          aprobada_por: string | null
          estado_de_la_correccion: string | null
          cantidad_unidades: number | null
          numero_de_unidad: number | null
          carroceria: string | null
          ve_lo_comercial: boolean | null
          monto_venta: number | null
          moneda: string | null
          incluye_igv: boolean | null
          forma_pago: string | null
        }[]
      }
      cotizacion_aprobada_del_codigo: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          orden_numero: string | null
          cotizacion_numero: string | null
          version: number | null
          aprobada_en: string | null
          aprobada_por: string | null
          estado_de_la_correccion: string | null
          cantidad_unidades: number | null
          numero_de_unidad: number | null
          carroceria: string | null
          fecha_entrega: string | null
          ficha: Json | null
          accesorios: Json | null
        }[]
      }
      cotizacion_fue_aprobada: {
        Args: {
          p_cotizacion: string | null
        }
        Returns: boolean
      }
      cotizacion_lo_aprobado: {
        Args: {
          p_cotizacion: string | null
        }
        Returns: {
          monto: number | null
          moneda: string | null
          incluye_igv: boolean | null
          unidades: number | null
          aprobada_en: string | null
          ultimo_igv: boolean | null
        }[]
      }
      cotizaciones_con_factura: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          cotizacion: string | null
        }[]
      }
      cotizaciones_para_facturar: {
        Args: Record<PropertyKey, never>
        Returns: {
          cotizacion_id: string | null
          numero: string | null
          codigo_interno: string | null
          cliente_id: string | null
          cliente: string | null
          cliente_documento: string | null
          cliente_direccion: string | null
          carroceria: string | null
          moneda: string | null
          monto_venta: number | null
          incluye_igv: boolean | null
          en_correccion: boolean | null
          aprobada_en: string | null
          archivo_ruta: string | null
          archivo_mime: string | null
          archivo_nombre: string | null
          facturas: number | null
          facturado: number | null
          cobrado: number | null
          facturado_otra_moneda: number | null
          cobrado_otra_moneda: number | null
        }[]
      }
      crear_compra_agrupada: {
        Args: {
          p_id: string | null
          p_proveedor: string | null
          p_referencia: string | null
          p_detalles: Json | null
          p_fecha: string | null
          p_condicion: string | null
          p_dias: number | null
          p_moneda: string | null
        }
        Returns: string
      }
      crear_etapas_ot: {
        Args: {
          p_orden_id: string | null
        }
        Returns: number
      }
      crear_orden_compra_material: {
        Args: {
          p_id: string | null
          p_requerimiento_id: string | null
          p_proveedor: string | null
          p_referencia: string | null
          p_detalles: Json | null
          p_fecha_estimada?: string | null
        }
        Returns: string
      }
      crear_orden_compra_material_con_pago: {
        Args: {
          p_id: string | null
          p_requerimiento_id: string | null
          p_proveedor: string | null
          p_referencia: string | null
          p_detalles: Json | null
          p_fecha_estimada: string | null
          p_condicion: string | null
          p_dias: number | null
          p_moneda: string | null
        }
        Returns: string
      }
      crear_ot_de_cotizacion_en_el_sistema: {
        Args: {
          p_cotizacion: string | null
          p_orden: string | null
          p_numero: string | null
          p_codigo_interno: string | null
          p_tipo_unidad: Database["public"]["Enums"]["tipo_unidad_carroceria"] | null
          p_fecha_entrega: string | null
          p_ruta_pdf: string | null
          p_nombre_pdf: string | null
          p_tamano_pdf: number | null
          p_marca: string | null
          p_modelo: string | null
          p_unidad: number | null
          p_plantilla: string | null
          p_ficha: Json | null
          p_accesorios: Json | null
        }
        Returns: string
      }
      crear_ot_sin_cotizacion_en_el_sistema: {
        Args: {
          p_orden: string | null
          p_numero: string | null
          p_cliente: string | null
          p_unidad: string | null
          p_sede: string | null
          p_tipo_carroceria: string | null
          p_tipo_trabajo: Database["public"]["Enums"]["tipo_trabajo_ot"] | null
          p_prioridad: Database["public"]["Enums"]["prioridad_ot"] | null
          p_descripcion: string | null
          p_especificaciones: string | null
          p_inicio: string | null
          p_fin: string | null
          p_entrega: string | null
          p_responsable: string | null
          p_observaciones: string | null
          p_ruta_pdf: string | null
          p_nombre_pdf: string | null
          p_tamano_pdf: number | null
          p_plantilla: string | null
          p_ficha: Json | null
          p_accesorios: Json | null
        }
        Returns: string
      }
      crear_personal: {
        Args: {
          p_nombres: string | null
          p_apellidos: string | null
          p_correo: string | null
          p_clave: string | null
          p_rol_id: string | null
          p_sede_id: string | null
          p_area_id?: string | null
          p_cargo?: string | null
          p_documento?: string | null
          p_telefono?: string | null
          p_es_operario?: boolean | null
          p_costo_hora?: number | null
        }
        Returns: string
      }
      crear_requerimiento_material: {
        Args: {
          p_orden_id: string | null
          p_area_destino: string | null
          p_materiales: string[] | null
        }
        Returns: string
      }
      cronograma_fechas_por_reporte: {
        Args: {
          p_etapa: string | null
          p_al_reportar: boolean | null
        }
        Returns: null
      }
      cuenta_de_la_linea_de_compra: {
        Args: {
          p_detalle: string | null
        }
        Returns: {
          neto: number | null
          sin_reponer: number | null
          por_reponer: number | null
        }[]
      }
      cuenta_que_registra_cotizaciones: {
        Args: {
          p_activo: boolean | null
          p_rol: string | null
        }
        Returns: boolean
      }
      cumplimiento_de_proveedores: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          proveedor: string | null
          compras: number | null
          llegaron: number | null
          medidas: number | null
          a_tiempo: number | null
          devueltas: number | null
          atrasadas: number | null
          sin_fecha: number | null
          nuestras: number | null
        }[]
      }
      dar_por_leidos: {
        Args: {
          p_avisos: string[] | null
        }
        Returns: null
      }
      dar_por_revisada_la_recepcion: {
        Args: {
          p_compra: string | null
        }
        Returns: number
      }
      dar_por_terminada_la_garantia: {
        Args: {
          p_orden: string | null
          p_nota: string | null
        }
        Returns: string
      }
      dar_por_terminada_la_ot: {
        Args: {
          p_orden: string | null
          p_nota: string | null
        }
        Returns: string
      }
      datos_de_empresa: {
        Args: Record<PropertyKey, never>
        Returns: {
          razon_social: string | null
          nombre_comercial: string | null
          ruc: string | null
          direccion: string | null
          distrito: string | null
          provincia: string | null
          departamento: string | null
          telefono: string | null
          correo: string | null
          web: string | null
          gerente_general: string | null
          gerente_general_cargo: string | null
        }[]
      }
      datos_de_ordenes_para_diseno: {
        Args: {
          p_ordenes: string[] | null
        }
        Returns: {
          orden_id: string | null
          cliente: string | null
          placa: string | null
          codigo_interno: string | null
          numero_chasis: string | null
          marca: string | null
          modelo: string | null
        }[]
      }
      datos_de_recojo: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          con_factura: boolean | null
          comprobante_adjunto: boolean | null
          codigo_interno: string | null
        }[]
      }
      de_donde_se_quedo_sin: {
        Args: {
          p_devuelto: number | null
          p_sin_llegar: number | null
          p_se_fue: number | null
          p_no_recogio: number | null
          p_sigue: number | null
        }
        Returns: {
          de_lo_que_se_fue: number | null
          de_lo_que_no_recogio: number | null
          de_lo_que_sigue: number | null
        }
      }
      de_quien_es_el_codigo: {
        Args: {
          p_codigo: string | null
          p_menos: string | null
        }
        Returns: string
      }
      decidir_compra_segun_lo_visto: {
        Args: {
          p_compra: string | null
          p_aprueba: boolean | null
          p_motivo: string | null
          p_visto: Json | null
        }
        Returns: string
      }
      decidir_servicio_segun_lo_visto: {
        Args: {
          p_id: string | null
          p_aprueba: boolean | null
          p_motivo: string | null
          p_visto: Json | null
        }
        Returns: string
      }
      decir_lo_del_codigo: {
        Args: {
          p_codigo: string | null
        }
        Returns: string
      }
      decir_lo_registrado: {
        Args: {
          p_lleva: string[] | null
        }
        Returns: string
      }
      decisiones_tomadas: {
        Args: {
          p_desde: string | null
          p_hasta: string | null
        }
        Returns: {
          tipo: string | null
          documento: string | null
          nombre: string | null
          detalle: string | null
          codigo: string | null
          decision: string | null
          decidido_en: string | null
          puesto: string | null
          motivo: string | null
          enlace: string | null
        }[]
      }
      definir_etapas_diseno: {
        Args: {
          p_orden_id: string | null
          p_etapas: string[] | null
        }
        Returns: number
      }
      definir_etapas_ponderadas: {
        Args: {
          p_orden_id: string | null
          p_config: Json | null
        }
        Returns: number
      }
      dejar_de_esperar_lo_que_falta: {
        Args: {
          p_detalle: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      dejar_de_esperar_reposicion: {
        Args: {
          p_devolucion: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      desarchivar_cotizacion: {
        Args: {
          p_cotizacion: string | null
        }
        Returns: string
      }
      descansos_sin_pagar: {
        Args: {
          p_con_ficha?: boolean | null
        }
        Returns: {
          trabajador_id: string | null
          fecha: string | null
          horas: number | null
        }[]
      }
      descartar_persona_por_confirmar: {
        Args: {
          p_persona: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      descontar_nota_credito: {
        Args: {
          p_nota: string | null
          p_factura: string | null
          p_monto: number | null
        }
        Returns: string
      }
      descuentos_pendientes: {
        Args: {
          p_hasta?: string | null
        }
        Returns: {
          trabajador_id: string | null
          concepto: string | null
          fecha: string | null
          horas: number | null
          tardanzas: number | null
          porcentaje: number | null
          base: number | null
          monto: number | null
          detalle: string | null
          regla_cada: number | null
          regla_porcentaje: number | null
        }[]
      }
      descuentos_sin_aplicar: {
        Args: {
          p_hasta: string | null
        }
        Returns: {
          trabajador_id: string | null
          concepto: string | null
          fecha: string | null
          horas: number | null
          tardanzas: number | null
          porcentaje: number | null
          base: number | null
          monto: number | null
          detalle: string | null
          regla_cada: number | null
          regla_porcentaje: number | null
          en_su_recibo: boolean | null
        }[]
      }
      descuentos_vigentes: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      deshacer_el_termino_de_la_ot: {
        Args: {
          p_orden: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      despachar_material: {
        Args: {
          p_id: string | null
          p_requerimiento_detalle_id: string | null
          p_cantidad: number | null
          p_responsable_id: string | null
        }
        Returns: string
      }
      despachar_material_con_foto: {
        Args: {
          p_id: string | null
          p_detalle: string | null
          p_cantidad: number | null
          p_responsable: string | null
          p_recibe: string | null
          p_foto: string | null
        }
        Returns: string
      }
      detalle_costeo_ot: {
        Args: {
          p_orden: string | null
        }
        Returns: {
          fuente: string | null
          fecha: string | null
          concepto: string | null
          detalle: string | null
          cantidad: number | null
          unidad: string | null
          precio_unitario: number | null
          moneda: string | null
          monto: number | null
          referencia: string | null
        }[]
      }
      detraccion_elegida: {
        Args: {
          p_detraccion: string | null
          p_motivo: string | null
        }
        Returns: {
          afecta: boolean | null
          codigo: string | null
          porcentaje: number | null
          minimo: number | null
          motivo: string | null
        }
      }
      devolucion_reembolsada: {
        Args: {
          p_devolucion: string | null
        }
        Returns: boolean
      }
      devoluciones_por_reponer: {
        Args: Record<PropertyKey, never>
        Returns: {
          devolucion_id: string | null
          fecha: string | null
          compra: string | null
          orden_compra_id: string | null
          proveedor: string | null
          material: string | null
          unidad: string | null
          devuelto: number | null
          repuesto: number | null
          documento: string | null
          motivo: string | null
        }[]
      }
      devoluciones_sin_nota_credito: {
        Args: Record<PropertyKey, never>
        Returns: {
          devolucion_id: string | null
          fecha: string | null
          compra: string | null
          orden_compra_id: string | null
          proveedor: string | null
          material: string | null
          unidad: string | null
          cantidad: number | null
          importe: number | null
          moneda: string | null
          documento: string | null
          facturas: Json | null
        }[]
      }
      devolver_al_proveedor: {
        Args: {
          p_id: string | null
          p_ingreso: string | null
          p_cantidad: number | null
          p_documento: string | null
          p_motivo: string | null
          p_se_repone: boolean | null
        }
        Returns: string
      }
      dias_de_taller: {
        Args: {
          p_desde: string | null
          p_hasta: string | null
        }
        Returns: number
      }
      dias_de_taller_de_la_oficina: {
        Args: Record<PropertyKey, never>
        Returns: {
          trabajador_id: string | null
          desde: string | null
          hasta: string | null
        }[]
      }
      dias_de_taller_de_los_tramos: {
        Args: {
          p_desde: string[] | null
          p_hasta: string[] | null
        }
        Returns: {
          dia: string | null
        }[]
      }
      dias_en_espera: {
        Args: {
          p_desde: string | null
        }
        Returns: number
      }
      dias_en_espera_de: {
        Args: {
          p_desde: string[] | null
        }
        Returns: {
          posicion: number | null
          desde: string | null
          dias: number | null
        }[]
      }
      dias_habiles_en_espera_de: {
        Args: {
          p_desde: string[] | null
        }
        Returns: {
          posicion: number | null
          dias: number | null
        }[]
      }
      dias_habiles_entre: {
        Args: {
          p_desde: string | null
          p_hasta: string | null
        }
        Returns: number
      }
      dias_por_vencer: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      dias_que_paga_un_recibo: {
        Args: Record<PropertyKey, never>
        Returns: {
          trabajador_id: string | null
          desde: string | null
          hasta: string | null
        }[]
      }
      dias_sin_cambio: {
        Args: Record<PropertyKey, never>
        Returns: {
          fecha: string | null
          facturas: number | null
          cotizaciones: number | null
          ordenes: number | null
          servicios: number | null
          gastos: number | null
        }[]
      }
      dias_sin_taller: {
        Args: {
          p_desde: string | null
          p_hasta: string | null
        }
        Returns: {
          fecha: string | null
          feriado: boolean | null
          recargo: number | null
        }[]
      }
      documentacion_de_unidades: {
        Args: {
          p_unidad?: string | null
        }
        Returns: {
          unidad_id: string | null
          placa: string | null
          codigo_interno: string | null
          numero_chasis: string | null
          unidad_marca: string | null
          unidad_modelo: string | null
          unidad_anio: number | null
          unidad_color: string | null
          carroceria_catalogo: string | null
          tipo_vehiculo_unidad: string | null
          cliente_id: string | null
          cliente: string | null
          tipo_documento: string | null
          documento: string | null
          hoja_id: string | null
          actividad: string | null
          fecha: string | null
          producto: string | null
          tipo_vehiculo: string | null
          categoria: string | null
          marca: string | null
          modelo: string | null
          carroceria: string | null
          color: string | null
          largo_m: number | null
          ancho_m: number | null
          alto_m: number | null
          peso_bruto_kg: number | null
          peso_neto_kg: number | null
          carga_util_kg: number | null
          vin: string | null
          ejes: number | null
          ruedas: number | null
          tipo_llanta: string | null
          formula_rodante: string | null
          marca_origen: string | null
          modelo_origen: string | null
          anio_fabricacion: number | null
          anio_modificacion: number | null
          requiere_modificacion: boolean | null
          modificacion_detalle: string | null
          nota: string | null
          tipo_origen: string | null
          categoria_origen: string | null
          ejes_origen: number | null
          ruedas_origen: number | null
          documentos: string[] | null
          facturas_mwp: string | null
          registrado_en: string | null
          actualizado_en: string | null
          actualizo: string | null
        }[]
      }
      documentacion_unidades_para_elegir: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          placa: string | null
          codigo_interno: string | null
          carroceria: string | null
          cliente: string | null
          tiene_hoja: boolean | null
        }[]
      }
      documento_de_la_os: {
        Args: {
          p_orden_servicio: string | null
          p_documento: string | null
        }
        Returns: string
      }
      documento_de_servicio_no_aplica: {
        Args: {
          p_orden_servicio: string | null
          p_documento: string | null
          p_no_aplica: boolean | null
        }
        Returns: boolean
      }
      documento_unidad_carpeta_valida: {
        Args: {
          p_ruta: string | null
        }
        Returns: boolean
      }
      documento_unidad_ruta_adjunta: {
        Args: {
          p_ruta: string | null
        }
        Returns: boolean
      }
      documento_unidad_subido: {
        Args: {
          p_unidad: string | null
          p_ruta: string | null
        }
        Returns: string
      }
      documentos_compra_tesoreria: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          orden_compra_id: string | null
          tipo: string | null
          nombre_archivo: string | null
          ruta_storage: string | null
          mime_type: string | null
          tamano_bytes: number | null
          subido_por: string | null
          creado_en: string | null
          proveedor: string | null
          referencia: string | null
          fecha_estimada: string | null
          orden_id: string | null
          numero_ot: string | null
          area_destino: string | null
          vinculos_ot: Json | null
        }[]
      }
      documentos_de_la_unidad: {
        Args: {
          p_unidad: string | null
        }
        Returns: {
          id: string | null
          clase: string | null
          descripcion: string | null
          archivo_nombre: string | null
          archivo_mime: string | null
          archivo_tamano: number | null
          subido_en: string | null
          subido_por: string | null
          subio: string | null
          retirado_en: string | null
          retiro_motivo: string | null
          retiro: string | null
        }[]
      }
      documentos_de_las_compras: {
        Args: Record<PropertyKey, never>
        Returns: {
          tipo: string | null
          compra: string | null
          documento: string | null
          situacion: string | null
          desde: string | null
          dias: number | null
          numeros: string | null
        }[]
      }
      documentos_por_aprobar: {
        Args: Record<PropertyKey, never>
        Returns: {
          tipo: string | null
          id: string | null
          numero: string | null
          referencia: string | null
          origen: string | null
          proveedor: string | null
          proveedor_documento: string | null
          moneda: string | null
          monto: number | null
          monto_pen: number | null
          condicion_pago: string | null
          dias_credito: number | null
          fecha_estimada: string | null
          aprobacion: string | null
          pedida_en: string | null
          emitida_por: string | null
          decidida_por: string | null
          decidida_en: string | null
          motivo_rechazo: string | null
          motivo: string | null
          ordenes: string[] | null
          unidades: string[] | null
          lineas: Json | null
        }[]
      }
      dxf_esta_registrado: {
        Args: {
          p_ruta: string | null
        }
        Returns: boolean
      }
      editar_carroceria_ventas: {
        Args: {
          p_id: string | null
          p_nombre: string | null
          p_descripcion: string | null
          p_activo: boolean | null
        }
        Returns: string
      }
      editar_ot_con_historial: {
        Args: {
          p_orden: string | null
          p_version: string | null
          p_datos: Json | null
          p_motivo: string | null
        }
        Returns: string
      }
      editar_ot_con_historial_base: {
        Args: {
          p_orden: string | null
          p_version: string | null
          p_datos: Json | null
          p_motivo: string | null
        }
        Returns: string
      }
      editar_resumen_ot_administracion: {
        Args: {
          p_orden: string | null
          p_version: string | null
          p_version_unidad: string | null
          p_marca: string | null
          p_modelo: string | null
          p_anio: number | null
          p_responsable: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      emitir_compra_agrupada: {
        Args: {
          p_id: string | null
          p_proveedor_id: string | null
          p_referencia: string | null
          p_detalles: Json | null
          p_fecha: string | null
          p_condicion: string | null
          p_dias: number | null
          p_moneda: string | null
          p_con_factura: boolean | null
          p_codigo_interno: string | null
        }
        Returns: string
      }
      emitir_compra_de_requerimientos: {
        Args: {
          p_id: string | null
          p_lineas: Json | null
          p_proveedor_id: string | null
          p_referencia: string | null
          p_fecha: string | null
          p_condicion: string | null
          p_dias: number | null
          p_moneda: string | null
          p_con_factura: boolean | null
        }
        Returns: string
      }
      emitir_compra_del_area: {
        Args: {
          p_id: string | null
          p_proveedor_id: string | null
          p_referencia: string | null
          p_motivo: string | null
          p_detalles: Json | null
          p_fecha: string | null
          p_condicion: string | null
          p_dias: number | null
          p_moneda: string | null
          p_con_factura: boolean | null
          p_codigo_interno: string | null
        }
        Returns: string
      }
      emitir_compra_del_requerimiento: {
        Args: {
          p_id: string | null
          p_requerimiento_id: string | null
          p_items: number[] | null
          p_proveedor_id: string | null
          p_referencia: string | null
          p_detalles: Json | null
          p_fecha: string | null
          p_condicion: string | null
          p_dias: number | null
          p_moneda: string | null
          p_con_factura: boolean | null
        }
        Returns: string
      }
      emitir_compra_directa: {
        Args: {
          p_id: string | null
          p_proveedor_id: string | null
          p_referencia: string | null
          p_motivo: string | null
          p_detalles: Json | null
          p_fecha: string | null
          p_condicion: string | null
          p_dias: number | null
          p_moneda: string | null
          p_con_factura: boolean | null
          p_codigo_interno: string | null
        }
        Returns: string
      }
      emitir_orden_de_cotizacion: {
        Args: {
          p_cotizacion: string | null
          p_orden: string | null
          p_numero: string | null
          p_numero_fmi: string | null
          p_tipo_unidad: Database["public"]["Enums"]["tipo_unidad_carroceria"] | null
          p_marca: string | null
          p_modelo: string | null
          p_fecha_entrega: string | null
          p_ruta_pdf: string | null
          p_nombre_pdf: string | null
          p_tamano_pdf?: number | null
        }
        Returns: string
      }
      emitir_orden_servicio: {
        Args: {
          p_id: string | null
          p_proveedor_id: string | null
          p_orden_id: string | null
          p_area_id: string | null
          p_codigo_interno: string | null
          p_descripcion: string | null
          p_referencia: string | null
          p_fecha_inicio: string | null
          p_fecha_fin: string | null
          p_moneda: string | null
          p_monto: number | null
          p_condicion: string | null
          p_dias: number | null
          p_detraccion: string | null
          p_motivo_detraccion: string | null
          p_lleva_igv: boolean | null
        }
        Returns: string
      }
      emitir_requerimiento: {
        Args: {
          p_id: string | null
          p_tipo: string | null
          p_area_id: string | null
          p_codigo_interno: string | null
          p_justificacion: string | null
          p_fecha_requerida: string | null
          p_lineas: Json | null
        }
        Returns: string
      }
      emitir_requerimiento_del_area: {
        Args: {
          p_id: string | null
          p_area_id: string | null
          p_justificacion: string | null
          p_fecha_requerida: string | null
          p_lineas: Json | null
        }
        Returns: string
      }
      en_camino_por_material: {
        Args: {
          p_sin?: string | null
        }
        Returns: {
          material_id: string | null
          en_camino: number | null
          ocs: string | null
          por_aprobar: number | null
          ocs_por_aprobar: string | null
        }[]
      }
      en_mano_de_la_linea_de_compra: {
        Args: {
          p_detalle: string | null
        }
        Returns: number
      }
      enganchar_ot_a_su_cotizacion: {
        Args: {
          p_orden: string | null
          p_cotizacion: string | null
          p_unidad: number | null
          p_version: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      enlazar_rq_de_reposicion: {
        Args: {
          p_prestamo: string | null
          p_requerimiento: string | null
        }
        Returns: string
      }
      enlazar_vehiculo_con_su_ot: {
        Args: {
          p_registro: string | null
          p_codigo: string | null
        }
        Returns: {
          registro: string | null
          codigo_interno: string | null
          orden_numero: string | null
        }[]
      }
      entre_areas_cerrar: {
        Args: {
          p_regla: string | null
          p_tipo: string | null
          p_documento: string | null
        }
        Returns: number
      }
      entre_areas_deja_seguir: {
        Args: {
          p_regla: string | null
          p_tipo: string | null
          p_documento: string | null
          p_nombre: string | null
          p_codigo_interno?: string | null
          p_desde?: string | null
          p_motivo?: string | null
        }
        Returns: boolean
      }
      entre_areas_me_toca: {
        Args: {
          p_permiso: string | null
        }
        Returns: boolean
      }
      entre_areas_seguir: {
        Args: {
          p_regla: string | null
          p_tipo: string | null
          p_documento: string | null
          p_motivo: string | null
        }
        Returns: {
          pendiente: string | null
          ya_seguia: boolean | null
        }[]
      }
      entregado_de_requerimientos: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          requerimiento_id: string | null
          item: number | null
          entregado: number | null
          llegado: number | null
        }[]
      }
      entregar_boleta_planilla_diaria: {
        Args: {
          p_persona_id: string | null
        }
        Returns: string
      }
      entregas_para_devolver: {
        Args: {
          p_material: string | null
        }
        Returns: {
          id: string | null
          fecha: string | null
          codigo: string | null
          destino: string | null
          recibio: string | null
          documento: string | null
          entregado: number | null
          devuelto: number | null
        }[]
      }
      enviar_planilla_diaria: {
        Args: {
          p_id: string | null
        }
        Returns: string
      }
      envio_al_celular_configurado: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      equipo_cambiar_a_cargo: {
        Args: {
          p_equipo: string | null
          p_a_cargo: string | null
        }
        Returns: null
      }
      equipo_codigo_que_sigue: {
        Args: {
          p_categoria: string | null
        }
        Returns: string
      }
      equipo_reactivar: {
        Args: {
          p_equipo: string | null
          p_motivo: string | null
        }
        Returns: {
          codigo: string | null
          ya_estaba: boolean | null
        }[]
      }
      equipos_codigos_que_siguen: {
        Args: Record<PropertyKey, never>
        Returns: {
          categoria_id: string | null
          codigo: string | null
        }[]
      }
      equipos_historia: {
        Args: {
          p_equipo: string | null
        }
        Returns: {
          equipo_id: string | null
          averias: number | null
          averias_90: number | null
          repetidas: number | null
          repetidas_90: number | null
          no_quedo_bien: number | null
          horas_parado: number | null
          horas_parado_90: number | null
          abiertas: number | null
          parado_por: string | null
          parado_desde: string | null
          ultima_en: string | null
          codigo: string | null
          descripcion: string | null
        }[]
      }
      es_admin: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      es_aprobador_compras: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      es_codigo_de_ot: {
        Args: {
          p_codigo: string | null
        }
        Returns: boolean
      }
      es_compra_de_mi_area: {
        Args: {
          p_compra: string | null
        }
        Returns: boolean
      }
      es_cuenta_de_detracciones: {
        Args: {
          p_banco: string | null
        }
        Returns: boolean
      }
      es_foto_de_salida_de_requerimiento: {
        Args: {
          p_nombre: string | null
        }
        Returns: boolean
      }
      es_laborable: {
        Args: {
          p_fecha: string | null
        }
        Returns: boolean
      }
      es_responsable_del_area: {
        Args: {
          p_area: string | null
        }
        Returns: boolean
      }
      es_servicio_de_avisos: {
        Args: {
          p_endpoint: string | null
        }
        Returns: boolean
      }
      es_supervision_de_area: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      es_usuario_activo: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      escaneo_de_control_anotado: {
        Args: {
          p_ruta: string | null
        }
        Returns: boolean
      }
      escrituras_con_trabajo: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          codigo: string | null
        }[]
      }
      estado_de_cuenta_contratistas: {
        Args: {
          p_corte: string | null
        }
        Returns: {
          subcontrato_id: string | null
          numero: string | null
          subcontratista_id: string | null
          subcontratista: string | null
          codigo_interno: string | null
          ot: string | null
          cliente: string | null
          descripcion: string | null
          moneda: string | null
          monto: number | null
          estado: string | null
          avance_antes: number | null
          avance_corte: number | null
          ultimo_reporte: string | null
          pagado_antes: number | null
          pagado_semana: number | null
        }[]
      }
      estado_del_plazo: {
        Args: {
          p_fin_programada: string | null
          p_fin_real?: string | null
        }
        Returns: Database["public"]["Enums"]["estado_plazo"]
      }
      etapa_tiene_actividades_fuera_del_plazo: {
        Args: {
          p_etapa: string | null
        }
        Returns: boolean
      }
      etapas_abiertas_de_mi_area: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          codigo: string | null
          nombre: string | null
          padre_id: string | null
          inicio_plan: string | null
          fin_plan: string | null
          inicio_real: string | null
          ultimo_reporte: string | null
          semaforo: string | null
          dias_habiles: number | null
        }[]
      }
      etapas_de_siempre_codigo: {
        Args: {
          p_codigo: string | null
        }
        Returns: number
      }
      etapas_entre_areas: {
        Args: {
          p_codigo?: string | null
        }
        Returns: {
          etapa_id: string | null
          por_confirmar: boolean | null
          armada_por_puesto: string | null
          confirmada_en: string | null
          plazo_pendiente: boolean | null
          plazo_no_ampliado_en: string | null
          plazo_no_ampliado_motivo: string | null
        }[]
      }
      evaluar_aprobacion_compra: {
        Args: {
          p_compra: string | null
        }
        Returns: string
      }
      exigir_anulacion_de_recibo_honorarios: {
        Args: {
          p_recibo: string | null
        }
        Returns: null
      }
      exigir_carga_de_recibo_honorarios: {
        Args: {
          p_subcontrato: string | null
        }
        Returns: null
      }
      exigir_carga_de_rxh_personal: {
        Args: Record<PropertyKey, never>
        Returns: null
      }
      exigir_codigo_de_unidad: {
        Args: {
          p_codigo: string | null
        }
        Returns: string
      }
      exigir_evaluar_desempeno: {
        Args: Record<PropertyKey, never>
        Returns: null
      }
      exigir_gestion_de_subcontrato: {
        Args: {
          p_tipo: string | null
        }
        Returns: null
      }
      exigir_gestion_del_subcontrato: {
        Args: {
          p_subcontrato: string | null
        }
        Returns: null
      }
      exigir_la_unidad_de_la_pantalla: {
        Args: {
          p_lineas: Json | null
        }
        Returns: null
      }
      exigir_mano_sobre_rxh_personal: {
        Args: {
          p_id: string | null
        }
        Returns: null
      }
      exigir_permiso: {
        Args: {
          p_permiso: string | null
        }
        Returns: null
      }
      exigir_permiso_del_puesto: {
        Args: {
          p_permiso: string | null
        }
        Returns: null
      }
      exigir_ver_codigos_de_diseno: {
        Args: Record<PropertyKey, never>
        Returns: null
      }
      exigir_ver_tiempos_de_entrega: {
        Args: Record<PropertyKey, never>
        Returns: null
      }
      factura_alcanza_para: {
        Args: {
          p_factura: string | null
          p_compra: string | null
        }
        Returns: boolean
      }
      factura_de_la_compra_en_contabilidad: {
        Args: {
          p_compra: string | null
        }
        Returns: string
      }
      factura_de_la_compra_en_contabilidad_sin_permiso: {
        Args: {
          p_compra: string | null
        }
        Returns: string
      }
      factura_del_anexo: {
        Args: {
          p_documento: string | null
        }
        Returns: {
          adquisicion_id: string | null
          estado: string | null
          cubre_su_oc: boolean | null
          numero: string | null
          bucket: string | null
          ruta: string | null
          pagado: number | null
          saldo: number | null
          moneda: string | null
          alcanza: boolean | null
        }[]
      }
      factura_parcial_comun: {
        Args: {
          p_compra: string | null
        }
        Returns: string
      }
      factura_parcial_comun_de: {
        Args: {
          p_compra: string | null
        }
        Returns: {
          adquisicion_id: string | null
          numero: string | null
          otras: string | null
        }[]
      }
      factura_que_no_toma_lo_pagado_a_cuenta: {
        Args: {
          p_ordenes: string[] | null
          p_parciales: string[] | null
          p_moneda: string | null
          p_total: number | null
        }
        Returns: string
      }
      facturacion_en_espera: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          cotizacion: string | null
          desde: string | null
          dias: number | null
        }[]
      }
      facturacion_pendientes: {
        Args: Record<PropertyKey, never>
        Returns: {
          por_facturar: number | null
          por_cobrar: number | null
        }[]
      }
      facturacion_por_unidad: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          cotizacion: string | null
          unidades: number | null
          numero_de_unidad: number | null
          codigo_interno: string | null
          desde: string | null
          dias: number | null
          parte: number | null
          facturas: number | null
          facturado: number | null
          cobrado: number | null
          facturado_otra_moneda: number | null
          cobrado_otra_moneda: number | null
          ot_numero: string | null
        }[]
      }
      facturado_de_compras: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          orden_compra_id: string | null
          total: number | null
          facturado: number | null
          completa: boolean | null
          facturas: Json | null
          notas: number | null
        }[]
      }
      facturas_a_cuenta_del_ruc: {
        Args: {
          p_ruc: string | null
          p_moneda: string | null
        }
        Returns: {
          adquisicion_id: string | null
        }[]
      }
      facturas_de_la_compra: {
        Args: {
          p_compra: string | null
        }
        Returns: {
          adquisicion_id: string | null
          parcial: boolean | null
        }[]
      }
      facturas_en_espera: {
        Args: {
          p_facturas?: string[] | null
        }
        Returns: {
          adquisicion_id: string | null
          orden_compra_id: string | null
          compra: string | null
          total: number | null
          moneda: string | null
          desde: string | null
        }[]
      }
      facturas_frente_a_sus_compras: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          adquisicion_id: string | null
          ordenes: Json | null
          total_oc: number | null
          diferencia: number | null
          control: string | null
        }[]
      }
      facturas_para_descontar: {
        Args: {
          p_compra: string | null
        }
        Returns: {
          id: string | null
          numero: string | null
          moneda: string | null
          fecha_emision: string | null
          total: number | null
          saldo: number | null
        }[]
      }
      facturas_para_la_nota: {
        Args: {
          p_nota: string | null
        }
        Returns: {
          factura_id: string | null
          numero: string | null
          fecha: string | null
          total: number | null
          saldo: number | null
        }[]
      }
      facturas_que_cobran_lo_que_no_llego: {
        Args: {
          p_compra: string | null
        }
        Returns: {
          id: string | null
          numero_documento: string | null
          moneda: string | null
          control: string | null
          diferencia: number | null
          saldo: number | null
          pagado: number | null
          con_otra_nota: boolean | null
          sin_su_nota: boolean | null
        }[]
      }
      facturas_que_solo_cobran_lo_que_no_llego: {
        Args: Record<PropertyKey, never>
        Returns: {
          adquisicion_id: string | null
        }[]
      }
      facturas_que_toman_el_pago_a_cuenta: {
        Args: {
          p_compra: string | null
        }
        Returns: {
          adquisicion_id: string | null
          numero: string | null
          ordenes: string | null
          saldo: number | null
          de_su_oc: boolean | null
        }[]
      }
      facturas_venta_toman_su_codigo: {
        Args: {
          p_cotizacion: string | null
        }
        Returns: number
      }
      familia_del_aviso: {
        Args: {
          p_tabla: string | null
          p_titulo: string | null
        }
        Returns: string
      }
      fecha_de_lima: {
        Args: {
          p_en: string | null
        }
        Returns: string
      }
      fecha_prometida_de_compra: {
        Args: {
          p_oc: string | null
          p_os: string | null
        }
        Returns: string
      }
      ficha_de_la_plantilla_para_la_ot: {
        Args: {
          p_plantilla: string | null
        }
        Returns: Json
      }
      ficha_tecnica_de_unidades: {
        Args: {
          p_unidades?: string[] | null
          p_codigos?: string[] | null
          p_orden?: string | null
        }
        Returns: {
          id: string | null
          unidad_id: string | null
          codigo: string | null
          parte: string | null
          nombre_archivo: string | null
          tamano_bytes: number | null
          creado_en: string | null
          de_la_orden: boolean | null
        }[]
      }
      fijar_condicion_pago_compra: {
        Args: {
          p_compra: string | null
          p_condicion: string | null
          p_dias: number | null
          p_moneda: string | null
        }
        Returns: string
      }
      fijar_datos_compra: {
        Args: {
          p_compra: string | null
          p_con_factura: boolean | null
          p_codigo_interno: string | null
        }
        Returns: string
      }
      fijar_merma_ot: {
        Args: {
          p_orden: string | null
          p_porcentaje: number | null
          p_motivo: string | null
        }
        Returns: string
      }
      fijar_peso_plano: {
        Args: {
          p_plano: string | null
          p_peso: number | null
        }
        Returns: string
      }
      fijar_precio_compra_material: {
        Args: {
          p_detalle: string | null
          p_precio: number | null
          p_con_igv: boolean | null
        }
        Returns: string
      }
      fijar_presupuesto_ot: {
        Args: {
          p_orden: string | null
          p_monto: number | null
          p_motivo: string | null
        }
        Returns: null
      }
      fijar_regla_aprobacion_compras: {
        Args: {
          p_activa: boolean | null
          p_monto_desde: number | null
          p_rol_aprobador: string | null
        }
        Returns: string
      }
      fijar_stock_de_seguridad: {
        Args: {
          p_material: string | null
          p_minimo: number | null
          p_por_mayor: number | null
        }
        Returns: string
      }
      fijar_stock_minimo: {
        Args: {
          p_material: string | null
          p_minimo: number | null
        }
        Returns: string
      }
      flota_sigue_en_taller: {
        Args: {
          p_flota: string | null
        }
        Returns: boolean
      }
      fn_rq_avisar: {
        Args: {
          p_rq: string | null
          p_titulo: string | null
          p_cuerpo: string | null
          p_a: string | null
        }
        Returns: null
      }
      foto_de_material_anotada: {
        Args: {
          p_ruta: string | null
        }
        Returns: boolean
      }
      foto_de_recojo_anotada: {
        Args: {
          p_ruta: string | null
        }
        Returns: boolean
      }
      foto_de_salida_de_requerimiento: {
        Args: {
          p_movimiento: string | null
        }
        Returns: string
      }
      foto_de_subcontratista_anotada: {
        Args: {
          p_ruta: string | null
        }
        Returns: boolean
      }
      frente_para_alinearse: {
        Args: {
          p_usuario: string | null
        }
        Returns: {
          frente: string | null
          nombre: string | null
        }[]
      }
      garantias_a_quien_se_aviso: {
        Args: {
          p_reclamo: string | null
        }
        Returns: {
          administracion: boolean | null
          garantias: boolean | null
          gerencia: boolean | null
        }[]
      }
      garantias_anotar_causa: {
        Args: {
          p_reclamo: string | null
          p_causa: string | null
          p_detalle: string | null
        }
        Returns: string
      }
      garantias_anotar_fotos: {
        Args: {
          p_reclamo: string | null
          p_fotos: Json | null
        }
        Returns: null
      }
      garantias_anular: {
        Args: {
          p_reclamo: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      garantias_avisar_la_causa: {
        Args: {
          p_reclamo: string | null
        }
        Returns: null
      }
      garantias_cerrar_con_su_causa: {
        Args: {
          p_reclamo: string | null
        }
        Returns: boolean
      }
      garantias_confirmar_unidad: {
        Args: {
          p_reclamo: string | null
          p_unidad: string | null
        }
        Returns: {
          reclamo: string | null
          numero_reclamo: string | null
          unidad: string | null
        }[]
      }
      garantias_enlazar_ot: {
        Args: {
          p_reclamo: string | null
          p_orden: string | null
        }
        Returns: {
          reclamo: string | null
          numero_ot: string | null
        }[]
      }
      garantias_foto_anotada: {
        Args: {
          p_ruta: string | null
        }
        Returns: boolean
      }
      garantias_no_procede: {
        Args: {
          p_reclamo: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      garantias_ots_para_enlazar: {
        Args: {
          p_reclamo: string | null
        }
        Returns: {
          orden: string | null
          numero: string | null
          estado: string | null
          creada: string | null
        }[]
      }
      garantias_reclamos_visibles: {
        Args: {
          p_id: string | null
        }
        Returns: {
          id: string | null
          numero: string | null
          estado: string | null
          situacion: string | null
          creado_en: string | null
          dias_en_espera: number | null
          descripcion: string | null
          trae: string | null
          contacto: string | null
          unidad_id: string | null
          placa: string | null
          codigo_interno: string | null
          carroceria: string | null
          cliente: string | null
          orden_id: string | null
          orden_numero: string | null
          orden_estado: string | null
          ot_enlazada_en: string | null
          enlazo: string | null
          no_procede_motivo: string | null
          causa: string | null
          causa_detalle: string | null
          cerrado_en: string | null
          cerro: string | null
          cerro_puesto: string | null
          registro: string | null
          registro_puesto: string | null
          fotos: number | null
          anulado_en: string | null
          anulo: string | null
          motivo_anulacion: string | null
          puede_enlazar: boolean | null
          puede_no_procede: boolean | null
          puede_causa: boolean | null
          puede_anular: boolean | null
          garantia_terminada_en: string | null
          garantia_termino: string | null
          unidad_por_confirmar: string | null
          unidad_confirmada_en: string | null
          unidad_confirmo: string | null
          unidad_confirmo_puesto: string | null
          causa_anotada_en: string | null
          causa_anoto: string | null
          causa_anoto_puesto: string | null
          puede_causa_antes: boolean | null
        }[]
      }
      garantias_registrar: {
        Args: {
          p_id: string | null
          p_unidad: string | null
          p_descripcion: string | null
          p_trae: string | null
          p_contacto: string | null
          p_fotos: Json | null
          p_cliente: string | null
          p_unidad_escrita: string | null
        }
        Returns: {
          reclamo: string | null
          numero_reclamo: string | null
          aviso_administracion: boolean | null
          aviso_garantias: boolean | null
          aviso_gerencia: boolean | null
          unidad_por_confirmar: boolean | null
        }[]
      }
      garantias_unidades_para_elegir: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          placa: string | null
          codigo_interno: string | null
          carroceria: string | null
          marca: string | null
          cliente_id: string | null
          cliente: string | null
          reclamo_abierto: string | null
        }[]
      }
      garantias_unidades_por_confirmar: {
        Args: Record<PropertyKey, never>
        Returns: {
          reclamo: string | null
          numero: string | null
          cliente_id: string | null
          cliente: string | null
          unidad_escrita: string | null
          trae: string | null
          registro: string | null
          registro_puesto: string | null
          creado_en: string | null
          puede_confirmar: boolean | null
        }[]
      }
      gasto_operativo: {
        Args: {
          p_desde: string | null
          p_hasta: string | null
        }
        Returns: {
          fecha: string | null
          area_id: string | null
          area: string | null
          fuente: string | null
          grupo: string | null
          concepto: string | null
          detalle: string | null
          cantidad: number | null
          unidad: string | null
          moneda: string | null
          monto: number | null
          soles: number | null
          suma: boolean | null
          sin_precio: number | null
          documento: string | null
          referencia_id: string | null
          requerimiento_id: string | null
        }[]
      }
      gasto_operativo_lineas_calculado: {
        Args: {
          p_desde: string | null
          p_hasta: string | null
        }
        Returns: {
          fecha: string | null
          area_id: string | null
          fuente: string | null
          grupo: string | null
          concepto: string | null
          detalle: string | null
          cantidad: number | null
          unidad: string | null
          moneda: string | null
          monto: number | null
          soles: number | null
          suma: boolean | null
          sin_precio: number | null
          documento: string | null
          referencia_id: string | null
          requerimiento_id: string | null
        }[]
      }
      gastos_del_mes_oficina: {
        Args: {
          p_periodo: string | null
        }
        Returns: {
          monto: number | null
          sin_pago: number | null
        }[]
      }
      gastos_del_mes_reparto: {
        Args: {
          p_periodo: string | null
        }
        Returns: {
          codigo: string | null
          horas: number | null
          parte: number | null
        }[]
      }
      gerencia_decidir_rxh_personal: {
        Args: {
          p_id: string | null
          p_aprobar: boolean | null
          p_observacion: string | null
        }
        Returns: string
      }
      guardar_actividad_cronograma: {
        Args: {
          p_id: string | null
          p_padre: string | null
          p_nombre: string | null
          p_inicio_plan: string | null
          p_fin_plan: string | null
          p_planos: string[] | null
        }
        Returns: string
      }
      guardar_aparato_de_avisos: {
        Args: {
          p_endpoint: string | null
          p_p256dh: string | null
          p_auth: string | null
          p_aparato: string | null
        }
        Returns: string
      }
      guardar_caja: {
        Args: {
          p_id: string | null
          p_nombre: string | null
          p_tipo: string | null
          p_banco: string | null
          p_moneda: string | null
          p_saldo_inicial: number | null
          p_fecha_inicio: string | null
          p_activa: boolean | null
          p_apertura_ruta: string | null
          p_alta: boolean | null
        }
        Returns: string
      }
      guardar_cuentas_proveedor: {
        Args: {
          p_proveedor: string | null
          p_cuentas: Json | null
        }
        Returns: number
      }
      guardar_documentacion_unidad: {
        Args: {
          p_unidad: string | null
          p_datos: Json | null
        }
        Returns: string
      }
      guardar_etapa_codigo: {
        Args: {
          p_id: string | null
          p_codigo: string | null
          p_nombre: string | null
          p_area: string | null
          p_inicio_plan: string | null
          p_fin_plan: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      guardar_etapa_de_area: {
        Args: {
          p_id: string | null
          p_codigo: string | null
          p_padre: string | null
          p_area: string | null
          p_nombre: string | null
          p_inicio_plan: string | null
          p_fin_plan: string | null
        }
        Returns: string
      }
      guardar_etapas_libres: {
        Args: {
          p_orden_id: string | null
          p_config: Json | null
          p_vistas: Json | null
          p_etapa_actividad: string | null
        }
        Returns: number
      }
      guardar_ficha_diseno: {
        Args: {
          p_orden: string | null
          p_datos: Json | null
        }
        Returns: string
      }
      guardar_ficha_vehiculo: {
        Args: {
          p_registro: string | null
          p_accion: string | null
          p_datos: Json | null
        }
        Returns: string
      }
      guardar_lider_entrega_planos: {
        Args: {
          p_orden: string | null
          p_nombre: string | null
        }
        Returns: string
      }
      guardar_material_codigo: {
        Args: {
          p_id: string | null
          p_codigo: string | null
          p_material: string | null
          p_cantidad: number | null
          p_plano: string | null
          p_observacion: string | null
        }
        Returns: string
      }
      guardar_regla_clasificacion_clientes: {
        Args: {
          p_umbral: number | null
          p_meses: number | null
        }
        Returns: null
      }
      guardar_subcontratista: {
        Args: {
          p_id: string | null
          p_ruc: string | null
          p_nombre: string | null
          p_telefono: string | null
          p_banco: string | null
          p_numero_cuenta: string | null
          p_cci: string | null
          p_activo: boolean | null
        }
        Returns: string
      }
      guardar_subcontratista_de_tipo: {
        Args: {
          p_tipo: string | null
          p_id: string | null
          p_ruc: string | null
          p_nombre: string | null
          p_telefono: string | null
          p_banco: string | null
          p_numero_cuenta: string | null
          p_cci: string | null
          p_activo: boolean | null
        }
        Returns: string
      }
      guardar_subcontratista_mano_obra: {
        Args: {
          p_id: string | null
          p_ruc: string | null
          p_nombre: string | null
          p_telefono: string | null
          p_banco: string | null
          p_numero_cuenta: string | null
          p_cci: string | null
          p_activo: boolean | null
        }
        Returns: string
      }
      guias_por_emitir: {
        Args: Record<PropertyKey, never>
        Returns: {
          orden_compra_id: string | null
          numero: string | null
          proveedor: string | null
          peso_kg: number | null
          recojo: string | null
        }[]
      }
      historia_cierres_caja: {
        Args: {
          p_desde: string | null
          p_hasta: string | null
        }
        Returns: {
          id: string | null
          caja_id: string | null
          cuenta: string | null
          tipo: string | null
          banco: string | null
          moneda: string | null
          cuenta_activa: boolean | null
          con_captura: boolean | null
          fecha: string | null
          saldo_inicial: number | null
          ingresos: number | null
          egresos: number | null
          saldo_final: number | null
          saldo_banco: number | null
          diferencia: number | null
          observaciones: string | null
          cerrado_por: string | null
          cerrado_en: string | null
          reabierto_por: string | null
          reabierto_en: string | null
          motivo_reapertura: string | null
          con_captura_del_dia: boolean | null
        }[]
      }
      horas_en_texto: {
        Args: {
          p_horas: number | null
        }
        Returns: string
      }
      horas_extras_por_decidir: {
        Args: Record<PropertyKey, never>
        Returns: {
          trabajador_id: string | null
          nombre: string | null
          cargo: string | null
          fecha: string | null
          horas_del_dia: number | null
          extras: number | null
          por_decidir: number | null
          horas_tramo1: number | null
          horas_tramo2: number | null
          remuneracion_mensual: number | null
          cobra_con_recibo: boolean | null
        }[]
      }
      horas_por_codigo_del_mes: {
        Args: {
          p_periodo?: string | null
        }
        Returns: {
          periodo: string | null
          codigo: string | null
          horas: number | null
          total: number | null
          codigos: number | null
        }[]
      }
      huella_del_envio_de_correccion: {
        Args: {
          p_motivo: string | null
          p_cambios: Json | null
        }
        Returns: string
      }
      identificacion_ot_diseno: {
        Args: {
          p_ordenes: string[] | null
        }
        Returns: {
          orden_id: string | null
          numero: string | null
          codigo_interno: string | null
          tipo_unidad: string | null
        }[]
      }
      imagen_de_codigo_anotada: {
        Args: {
          p_ruta: string | null
        }
        Returns: boolean
      }
      importar_planilla_excel: {
        Args: {
          p_id: string | null
          p_planilla: string | null
          p_lineas: Json | null
        }
        Returns: string
      }
      indicadores_tablero: {
        Args: {
          p_sede_id?: string | null
        }
        Returns: {
          abiertas: number | null
          en_proceso: number | null
          pausadas: number | null
          atrasadas: number | null
          urgentes: number | null
          total: number | null
          por_estado: Json | null
        }[]
      }
      informe_archivo_subido: {
        Args: {
          p_informe: string | null
          p_ruta: string | null
        }
        Returns: string
      }
      informe_mensual_abrir: {
        Args: {
          p_area: string | null
          p_mes: string | null
        }
        Returns: string
      }
      informe_mensual_adjuntar: {
        Args: {
          p_id: string | null
          p_informe: string | null
          p_descripcion: string | null
          p_ruta: string | null
          p_nombre: string | null
        }
        Returns: string
      }
      informe_mensual_del_jefe: {
        Args: {
          p_informe: string | null
        }
        Returns: string
      }
      informe_mensual_enviar: {
        Args: {
          p_informe: string | null
        }
        Returns: string
      }
      informe_mensual_guardar: {
        Args: {
          p_informe: string | null
          p_renglones: Json | null
          p_dificultades: string | null
          p_plan: string | null
        }
        Returns: string
      }
      informe_mensual_retirar_evidencia: {
        Args: {
          p_archivo: string | null
        }
        Returns: string
      }
      informe_ruta_adjunta: {
        Args: {
          p_ruta: string | null
        }
        Returns: boolean
      }
      informe_ruta_del_jefe: {
        Args: {
          p_ruta: string | null
        }
        Returns: boolean
      }
      informes_de_diseno_propios: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          numero: number | null
          semana_inicio: string | null
          estado: string | null
          enviado_en: string | null
          revisado_en: string | null
        }[]
      }
      ingresos_para_devolver: {
        Args: Record<PropertyKey, never>
        Returns: {
          ingreso_id: string | null
          fecha: string | null
          compra: string | null
          proveedor: string | null
          material_id: string | null
          material: string | null
          unidad: string | null
          ingresado: number | null
          se_puede: number | null
          documento: string | null
        }[]
      }
      ingresos_por_validar: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          orden_compra_id: string | null
          referencia: string | null
          proveedor: string | null
          compra_directa: boolean | null
          orden_id: string | null
          orden_numero: string | null
          material_id: string | null
          material_codigo: string | null
          material: string | null
          unidad_medida: string | null
          cantidad: number | null
          precio_unitario: number | null
          moneda: string | null
          dejado_en: string | null
          dejado_por_nombre: string | null
          recogido_en: string | null
        }[]
      }
      inicio_registro_pagos_oficina: {
        Args: {
          p_trabajador_id: string | null
        }
        Returns: string
      }
      insumo_de_oficina: {
        Args: {
          p_material: string | null
          p_de_oficina: boolean | null
        }
        Returns: {
          id: string | null
          descripcion: string | null
          de_oficina: boolean | null
        }[]
      }
      insumos_de_compras: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          orden_compra_id: string | null
          detalle_id: string | null
          requerimiento_id: string | null
          requerimiento: string | null
          area: string | null
          codigo_interno: string | null
          item: number | null
          cantidad: number | null
        }[]
      }
      insumos_de_las_compras: {
        Args: {
          p_compras: string[] | null
          p_solo_a_medias: boolean | null
        }
        Returns: {
          orden_compra_id: string | null
          detalle_id: string | null
          material: string | null
          unidad: string | null
          compra: number | null
          corto: number | null
          linea_id: string | null
          item: number | null
          requerimiento: string | null
          area: string | null
          tipo: string | null
          falta: number | null
          aparte: boolean | null
          turno: number | null
        }[]
      }
      insumos_fuera_de_metrado: {
        Args: {
          p_requerimiento: string | null
        }
        Returns: string
      }
      insumos_que_quedan_tras_devolver: {
        Args: Record<PropertyKey, never>
        Returns: {
          linea_id: string | null
          quedo: number | null
        }[]
      }
      intercambiar_unidades_de_dos_ot: {
        Args: {
          p_orden: string | null
          p_version: string | null
          p_otra: string | null
          p_version_otra: string | null
          p_fecha_entrega: string | null
          p_fecha_entrega_otra: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      jornadas_validadas: {
        Args: Record<PropertyKey, never>
        Returns: {
          trabajador_id: string | null
          fecha: string | null
          horas: number | null
          ordinarias: number | null
          extras: number | null
          ordinarias_en_planilla: number | null
          extras_decididas: number | null
        }[]
      }
      juntar_lo_que_va_aparte: {
        Args: {
          p_detalle: string | null
          p_todo: boolean | null
        }
        Returns: number
      }
      justificante_anotado: {
        Args: {
          p_ruta: string | null
        }
        Returns: boolean
      }
      la_ot_avanzo: {
        Args: {
          p_orden: string | null
        }
        Returns: string
      }
      leo_el_rq_de_la_linea: {
        Args: {
          p_linea: string | null
        }
        Returns: boolean
      }
      levantar_observacion_ot: {
        Args: {
          p_orden: string | null
          p_area: string | null
          p_descripcion: string | null
        }
        Returns: string
      }
      liberar_cotizacion_a_tesoreria: {
        Args: {
          p_cotizacion: string | null
        }
        Returns: string
      }
      libre_de_los_pagos_de_compra: {
        Args: {
          p_compra: string | null
        }
        Returns: {
          pago_id: string | null
          orden: number | null
          fecha: string | null
          monto: number | null
          a_mano: number | null
          devuelto: number | null
          para_repartir: number | null
          tomado_solo: number | null
        }[]
      }
      limite_por_vencer: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      lineas_de_la_compra_que_entraron: {
        Args: {
          p_compra: string | null
        }
        Returns: {
          detalle_id: string | null
        }[]
      }
      lineas_por_recibir_sin_entrega: {
        Args: Record<PropertyKey, never>
        Returns: {
          orden_compra_id: string | null
          linea: string | null
          descripcion: string | null
          unidad: string | null
          comprada: number | null
          pendiente: number | null
          ya_recibida: boolean | null
        }[]
      }
      llegado_de_la_linea_de_compra: {
        Args: {
          p_detalle: string | null
          p_neto: number | null
        }
        Returns: {
          linea_id: string | null
          requerimiento_id: string | null
          falta: number | null
          entregado: number | null
          llegado: number | null
        }[]
      }
      lo_comprado_que_ya_es_suyo: {
        Args: {
          p_linea: string | null
        }
        Returns: {
          suyo: number | null
        }[]
      }
      lo_facturado_es_lo_que_llego: {
        Args: {
          p_compra: string | null
          p_facturado: number | null
        }
        Returns: boolean
      }
      lo_facturado_frente_a_lo_que_llego: {
        Args: {
          p_compra: string | null
        }
        Returns: {
          se_paga: number | null
          facturado: number | null
          notas: number | null
          se_sabe: boolean | null
          pasa: number | null
        }[]
      }
      lo_que_ata_la_unidad: {
        Args: {
          p_material: string | null
          p_unidad: string | null
          p_sin_rq?: string | null
        }
        Returns: string
      }
      lo_que_debe_diseno: {
        Args: {
          p_codigos: string[] | null
        }
        Returns: {
          codigo: string | null
          tiene_ot: boolean | null
          ficha_en: string | null
          planos: number | null
          planos_en: string | null
          materiales: number | null
          materiales_en: string | null
          etapas: number | null
          etapas_en: string | null
          dxf: number | null
          dxf_en: string | null
          area: string | null
          area_nombre: string | null
          tiene_etapa: boolean | null
          etapa: string | null
          comprometido: string | null
          entregado_en: string | null
          situacion: string | null
          dias: number | null
          por_vencer: boolean | null
          ficha_medidas_en: string | null
          ficha_vistas_en: string | null
        }[]
      }
      lo_que_falta_a_cuenta: {
        Args: {
          p_compra: string | null
        }
        Returns: {
          facturado: number | null
          tomado: number | null
          libre: number | null
          debe: number | null
          por_pagar: number | null
          otra_moneda: string | null
          comun: string | null
        }[]
      }
      lo_que_falta_en_el_almacen: {
        Args: {
          p_material: string | null
        }
        Returns: number
      }
      lo_que_falta_pagar_de_las_compras: {
        Args: {
          p_compras: string[] | null
        }
        Returns: {
          orden_compra_id: string | null
          falta: number | null
        }[]
      }
      lo_que_lleva_el_codigo: {
        Args: {
          p_codigo: string | null
        }
        Returns: string[]
      }
      lo_que_no_llego_de_las_compras: {
        Args: {
          p_compras: string[] | null
        }
        Returns: {
          linea: string | null
          orden_compra_id: string | null
          material: string | null
          unidad: string | null
          comprado: number | null
          cantidad: number | null
          motivo: string | null
          en: string | null
          por: string | null
          precio_unitario: number | null
          precio_con_igv: number | null
          devuelto: number | null
          facturado: number | null
          facturado_pasa: boolean | null
          sobra_a_cuenta: number | null
          tomado_por_otras: number | null
          pagado_por_su_factura: number | null
        }[]
      }
      lo_que_regreso_y_se_fue: {
        Args: {
          p_detalle: string | null
          p_neto?: number | null
          p_hasta?: string | null
          p_sin_contar?: string | null
        }
        Returns: {
          linea_id: string | null
          regreso: number | null
          se_fue: number | null
        }[]
      }
      lo_que_se_debe_de_la_compra: {
        Args: {
          p_compra: string | null
        }
        Returns: number
      }
      lo_que_se_paga_de_la_compra: {
        Args: {
          p_compra: string | null
        }
        Returns: number
      }
      lo_que_sobra_a_cuenta: {
        Args: {
          p_compra: string | null
        }
        Returns: {
          sobra: number | null
          de_otras: number | null
          por_factura: number | null
        }
      }
      lo_que_suma_el_recibo: {
        Args: Record<PropertyKey, never>
        Returns: {
          trabajador_id: string | null
          concepto: string | null
          fecha: string | null
          horas: number | null
          horas_tramo1: number | null
          horas_tramo2: number | null
          decision_id: string | null
          monto: number | null
          base: number | null
          detalle: string | null
          regla_cada: number | null
          regla_porcentaje: number | null
        }[]
      }
      lo_que_ya_no_le_llega: {
        Args: {
          p_detalle: string | null
        }
        Returns: {
          linea_id: string | null
          pierde: number | null
          espera: number | null
          lo_puso_almacen: number | null
        }[]
      }
      lo_que_ya_tiene_el_codigo_nuevo: {
        Args: {
          p_orden: string | null
          p_codigo: string | null
        }
        Returns: string
      }
      logistica_alta_material: {
        Args: {
          p_id: string | null
          p_descripcion: string | null
          p_categoria_id: string | null
          p_unidad_id: string | null
          p_especificacion?: string | null
        }
        Returns: {
          material_id: string | null
          ya_estaba: boolean | null
          codigo: string | null
          descripcion: string | null
          unidad: string | null
        }[]
      }
      logro_del_objetivo: {
        Args: {
          p_resultado: number | null
          p_meta: number | null
          p_sentido: string | null
        }
        Returns: number
      }
      lote_de_prueba: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      mandar_compra_a_recojo: {
        Args: {
          p_compra: string | null
        }
        Returns: string
      }
      mantenimiento_ots: {
        Args: Record<PropertyKey, never>
        Returns: {
          orden: string | null
          numero: string | null
          codigo: string | null
          estado: string | null
          prioridad: string | null
          cliente: string | null
          placa: string | null
          vehiculo: string | null
          descripcion: string | null
          entrega: string | null
          motivo_pausa: string | null
          en_planta: boolean | null
          ingreso_en: string | null
          salida_en: string | null
          abierta: boolean | null
          terminada_en: string | null
          ultimo_reporte: string | null
          reportes: number | null
        }[]
      }
      marcar_area_que_no_lleva: {
        Args: {
          p_codigo: string | null
          p_area: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      marcar_asistencia: {
        Args: {
          p_id: string | null
          p_trabajador_id: string | null
          p_tipo: string | null
          p_observacion?: string | null
        }
        Returns: string
      }
      marcar_asistencia_por_confirmar: {
        Args: {
          p_id: string | null
          p_persona: string | null
          p_nombres: string | null
          p_apellidos: string | null
          p_tipo: string | null
          p_observacion?: string | null
        }
        Returns: {
          marca: string | null
          persona: string | null
          hora: string | null
        }[]
      }
      marcar_compra_dejada_almacen: {
        Args: {
          p_compra: string | null
        }
        Returns: string
      }
      marcar_compra_en_recojo: {
        Args: {
          p_compra: string | null
        }
        Returns: string
      }
      marcar_compra_entregada_almacen: {
        Args: {
          p_compra: string | null
        }
        Returns: string
      }
      marcar_compra_recogida: {
        Args: {
          p_compra: string | null
        }
        Returns: string
      }
      marcar_compra_recogida_con_fotos: {
        Args: {
          p_compra: string | null
          p_fotos: Json | null
        }
        Returns: string
      }
      marcar_enterado_de_los_accesorios: {
        Args: {
          p_cambio: string | null
        }
        Returns: string
      }
      marcar_enterado_del_cambio: {
        Args: {
          p_cambio: string | null
        }
        Returns: string
      }
      marcar_etapa_codigo: {
        Args: {
          p_id: string | null
          p_paso: string | null
          p_fecha: string | null
          p_nota: string | null
        }
        Returns: string
      }
      marcar_fechas_reales_subcontrato: {
        Args: {
          p_id: string | null
          p_inicio: string | null
          p_fin: string | null
        }
        Returns: string
      }
      marcar_recojo_no_logrado: {
        Args: {
          p_id: string | null
          p_compra: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      marcar_vobo_verificacion: {
        Args: {
          p_paso: string | null
          p_avance: number | null
          p_valor: boolean | null
        }
        Returns: string
      }
      margen_ot: {
        Args: {
          p_orden: string | null
        }
        Returns: {
          moneda_venta: string | null
          precio_venta: number | null
          incluye_igv: boolean | null
          precio_neto: number | null
          cambio_venta: number | null
          precio_neto_pen: number | null
          costo_pen: number | null
          margen_pen: number | null
          margen_pct: number | null
          despachos_sin_precio: number | null
          lineas_sin_cambio: number | null
        }[]
      }
      material_con_movimientos: {
        Args: {
          p_id: string | null
        }
        Returns: boolean
      }
      material_con_pedidos: {
        Args: {
          p_id: string | null
        }
        Returns: boolean
      }
      material_ordenes_vivas: {
        Args: {
          p_id: string | null
        }
        Returns: {
          orden_id: string | null
          nombre: string | null
          creado_por: string | null
        }[]
      }
      materiales_para_valorizar: {
        Args: Record<PropertyKey, never>
        Returns: {
          material_id: string | null
          codigo: string | null
          descripcion: string | null
          unidad: string | null
          existencia: number | null
          ultima_compra: number | null
          moneda_compra: string | null
          precio: number | null
          moneda: string | null
          valorizado_en: string | null
          compra_con_oc: boolean | null
          precio_costeo: number | null
          moneda_costeo: string | null
          origen_costeo: string | null
        }[]
      }
      materiales_por_revisar: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          codigo: string | null
          descripcion: string | null
          especificacion: string | null
          categoria_id: string | null
          categoria: string | null
          unidad_id: string | null
          unidad: string | null
          dado_de_alta_por: string | null
          dado_de_alta_en: string | null
          en_ordenes: number | null
          con_movimientos: boolean | null
          con_pedidos: boolean | null
        }[]
      }
      materiales_unidos_a: {
        Args: {
          p_material: string | null
        }
        Returns: {
          id: string | null
        }[]
      }
      mensaje_compra_sin_aprobar: {
        Args: {
          p_compra: string | null
        }
        Returns: string
      }
      mes_en_curso_lima: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      mes_en_palabras: {
        Args: {
          p_mes: string | null
        }
        Returns: string
      }
      mes_en_texto: {
        Args: {
          p_mes: string | null
        }
        Returns: string
      }
      meses_sin_pagos_oficina: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          periodo: string | null
        }[]
      }
      meses_sin_planilla_taller: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          periodo: string | null
        }[]
      }
      metrado_de_requerimientos: {
        Args: {
          p_requerimientos: string[] | null
        }
        Returns: {
          linea_id: string | null
          requerimiento_id: string | null
          item: number | null
          estado: string | null
          metrado: number | null
          pedido_antes: number | null
          exceso: number | null
          planos: string | null
          sustento: string | null
          sustentado_por: string | null
          sustentado_en: string | null
          decision: string | null
          nota_decision: string | null
          decidido_por: string | null
          decidido_en: string | null
        }[]
      }
      metrado_por_linea: {
        Args: {
          p_requerimientos: string[] | null
        }
        Returns: {
          linea_id: string | null
          requerimiento_id: string | null
          item: number | null
          aplica: boolean | null
          metrado: number | null
          pedido_antes: number | null
          exceso: number | null
          sustento_id: string | null
          estado: string | null
        }[]
      }
      mi_cuenta_esta_de_baja: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      mi_rol: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      mi_sede: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      mi_usuario: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      mismo_emisor: {
        Args: {
          p_ruc_uno: string | null
          p_nombre_uno: string | null
          p_ruc_otro: string | null
          p_nombre_otro: string | null
        }
        Returns: boolean
      }
      mismo_envio: {
        Args: {
          p_registro: string | null
          p_momento: string | null
          p_envio: Json | null
        }
        Returns: boolean
      }
      mismo_proveedor: {
        Args: {
          p_uno: string | null
          p_otro: string | null
        }
        Returns: boolean
      }
      montos_de_compras: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          compra: string | null
          subtotal: number | null
          igv: number | null
          total: number | null
        }[]
      }
      motivo_para_no_anular_compra: {
        Args: {
          p_compra: string | null
        }
        Returns: string
      }
      mover_etapa_codigo: {
        Args: {
          p_id: string | null
          p_arriba: boolean | null
        }
        Returns: string
      }
      movimientos_caja_del_dia: {
        Args: {
          p_fecha: string | null
        }
        Returns: {
          id: string | null
          caja_id: string | null
          tipo: string | null
          monto: number | null
          descripcion: string | null
          codigo_interno: string | null
          operacion: string | null
          tipo_cambio: number | null
          origen: string | null
          origen_id: string | null
          otra_cuenta: string | null
          registrado_por: string | null
          creado_en: string | null
          anulado_en: string | null
          anulado_por: string | null
          motivo_anulacion: string | null
        }[]
      }
      nombre_de_material: {
        Args: {
          p_texto: string | null
        }
        Returns: string
      }
      nombre_de_oc: {
        Args: {
          p_numero: string | null
          p_referencia: string | null
        }
        Returns: string
      }
      nombre_unidad_almacen: {
        Args: {
          p_u: string | null
        }
        Returns: string
      }
      normalizar_codigo_interno: {
        Args: {
          p: string | null
        }
        Returns: string
      }
      normalizar_numero_factura: {
        Args: {
          p_numero: string | null
        }
        Returns: string
      }
      normalizar_placa: {
        Args: {
          p: string | null
        }
        Returns: string
      }
      notas_credito_a_favor: {
        Args: Record<PropertyKey, never>
        Returns: {
          nota_id: string | null
          numero: string | null
          proveedor: string | null
          ruc_proveedor: string | null
          factura_id: string | null
          factura: string | null
          fecha: string | null
          moneda: string | null
          monto: number | null
          a_favor: number | null
          archivo_ruta: string | null
          usado: Json | null
        }[]
      }
      notas_de_conformidad: {
        Args: {
          p_requerimientos?: string[] | null
          p_solo_abiertas?: boolean | null
        }
        Returns: {
          id: string | null
          movimiento_id: string | null
          requerimiento_id: string | null
          requerimiento: string | null
          item: number | null
          material: string | null
          unidad: string | null
          salio: number | null
          numero_salida: string | null
          salio_en: string | null
          tipo: string | null
          cantidad_recibida: number | null
          nota: string | null
          anotado_por: string | null
          anotado_en: string | null
          respuesta: string | null
          atendido_por: string | null
          atendido_en: string | null
          puede_atender: boolean | null
        }[]
      }
      notas_por_lo_que_no_llego: {
        Args: {
          p_compra: string | null
          p_facturas: Json | null
          p_dudosas: boolean | null
        }
        Returns: number
      }
      notificar_a_permiso: {
        Args: {
          p_permiso: string | null
          p_titulo: string | null
          p_cuerpo: string | null
          p_ruta: string | null
          p_tabla: string | null
          p_id: string | null
          p_excepto?: string | null
        }
        Returns: number
      }
      notificar_a_usuario: {
        Args: {
          p_usuario: string | null
          p_titulo: string | null
          p_cuerpo: string | null
          p_ruta: string | null
          p_tabla: string | null
          p_id: string | null
          p_excepto?: string | null
        }
        Returns: number
      }
      notificar_al_area_de_la_compra: {
        Args: {
          p_compra: string | null
          p_titulo: string | null
          p_cuerpo: string | null
          p_ruta: string | null
          p_tabla: string | null
          p_id: string | null
          p_excepto?: string | null
        }
        Returns: number
      }
      numero_de_la_proxima_ot: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      observar_reporte_diario: {
        Args: {
          p_id: string | null
          p_lado: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      oc_con_devolucion_por_resolver: {
        Args: {
          p_compra: string | null
        }
        Returns: boolean
      }
      oc_nace_de_un_rqa: {
        Args: {
          p_orden_compra: string | null
        }
        Returns: boolean
      }
      oc_que_traba_el_pago: {
        Args: {
          p_factura: string | null
        }
        Returns: {
          orden_compra_id: string | null
          numero: string | null
          referencia: string | null
          aprobacion: string | null
          pedida_en: string | null
        }[]
      }
      oc_ya_esta_pagada: {
        Args: {
          p_compra: string | null
        }
        Returns: boolean
      }
      ocs_que_traban_las_facturas: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          adquisicion_id: string | null
          orden_compra_id: string | null
          nombre: string | null
          aprobacion: string | null
          pedida_en: string | null
        }[]
      }
      oficina_dias_del_recibo: {
        Args: {
          p_trabajador: string | null
          p_desde: string | null
          p_hasta: string | null
        }
        Returns: number
      }
      oficina_pago_ya_no_dice: {
        Args: {
          p_pago: string | null
        }
        Returns: null
      }
      oficina_pago_ya_no_espera: {
        Args: {
          p_pago: string | null
        }
        Returns: null
      }
      orden_compra_de_ruta: {
        Args: {
          p_ruta: string | null
        }
        Returns: string
      }
      orden_de_ruta: {
        Args: {
          p_ruta: string | null
        }
        Returns: string
      }
      orden_garantia_terminada: {
        Args: {
          p_orden: string | null
        }
        Returns: boolean
      }
      orden_tiene_pdf: {
        Args: {
          p_orden: string | null
        }
        Returns: boolean
      }
      ordenes_compra_listado: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          numero: string | null
          referencia: string | null
          origen: string | null
          proveedor: string | null
          proveedor_documento: string | null
          moneda: string | null
          monto: number | null
          monto_pen: number | null
          condicion_pago: string | null
          dias_credito: number | null
          fecha_estimada: string | null
          aprobacion: string | null
          motivo_rechazo: string | null
          recojo: string | null
          entregado_almacen_en: string | null
          creado_en: string | null
          emitida_por: string | null
          motivo: string | null
          ordenes: string[] | null
          unidades: string[] | null
          lineas: number | null
          tiene_factura: boolean | null
        }[]
      }
      ordenes_de_codigo_interno: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          id: string | null
          numero: string | null
          estado: string | null
          descripcion: string | null
          fecha_entrega: string | null
          cliente: string | null
          cotizacion: string | null
          pdf_ruta: string | null
          pdf_nombre: string | null
          creado_en: string | null
        }[]
      }
      ordenes_de_cotizacion: {
        Args: {
          p_cotizacion: string | null
        }
        Returns: Json
      }
      ordenes_que_busca_diseno: {
        Args: {
          p_expresiones: string[] | null
        }
        Returns: {
          orden_id: string | null
        }[]
      }
      ordenes_que_salieron_de_la_cotizacion: {
        Args: {
          p_cotizacion: string | null
          p_sin: string | null
        }
        Returns: string[]
      }
      ordenes_servicio_listado: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          numero: string | null
          referencia: string | null
          proveedor: string | null
          proveedor_documento: string | null
          orden: string | null
          unidad: string | null
          area: string | null
          descripcion: string | null
          fecha_inicio: string | null
          fecha_fin: string | null
          moneda: string | null
          monto: number | null
          monto_pen: number | null
          condicion_pago: string | null
          dias_credito: number | null
          aprobacion: string | null
          motivo_rechazo: string | null
          estado: string | null
          motivo_anulacion: string | null
          observacion_conformidad: string | null
          creado_en: string | null
          emitida_por: string | null
          atrasada: boolean | null
        }[]
      }
      ot_abrir_sus_tramites: {
        Args: {
          p_ot: string | null
          p_termino: string | null
        }
        Returns: number
      }
      ot_acta_anterior_a_su_vehiculo: {
        Args: {
          p_orden: string | null
        }
        Returns: boolean
      }
      ot_anotar_para_poner_al_dia: {
        Args: {
          p_clave: string | null
        }
        Returns: null
      }
      ot_anotar_que_no_se_puso_al_dia: {
        Args: {
          p_orden: string | null
          p_motivo: string | null
        }
        Returns: null
      }
      ot_anulada_que_reabre_la_venta: {
        Args: {
          p_cotizacion: string | null
        }
        Returns: string
      }
      ot_avance_de_sus_etapas: {
        Args: {
          p_orden: string | null
        }
        Returns: number
      }
      ot_avisar_lo_que_falta_cerrar: {
        Args: {
          p_orden: string | null
          p_numero: string | null
          p_codigo: string | null
        }
        Returns: null
      }
      ot_como_se_lleva: {
        Args: {
          p_tipo: string | null
          p_cotizacion: string | null
          p_codigo_de_la_unidad: string | null
        }
        Returns: string
      }
      ot_como_termina: {
        Args: {
          p_orden: string | null
        }
        Returns: {
          codigo: string | null
          con_etapas: boolean | null
          avance: number | null
          falta: string | null
          terminada_en: string | null
          terminada_por_puesto: string | null
          terminada_avance: number | null
          terminada_nota: string | null
        }[]
      }
      ot_con_su_vehiculo_en_el_arenado: {
        Args: {
          p_orden: string | null
        }
        Returns: boolean
      }
      ot_cuando_salio_su_vehiculo: {
        Args: {
          p_orden: string | null
        }
        Returns: string
      }
      ot_donde_esta_su_unidad: {
        Args: {
          p_orden: string | null
        }
        Returns: string
      }
      ot_lista_para_facturar_desde: {
        Args: {
          p_orden: string | null
        }
        Returns: string
      }
      ot_llego_a_su_venta: {
        Args: {
          p_orden: string | null
        }
        Returns: {
          creado_por: string | null
          creado_en: string | null
        }[]
      }
      ot_lo_registrado: {
        Args: {
          p_orden: string | null
        }
        Returns: {
          clase: string | null
          codigo: string | null
          avance: number | null
          empezo: boolean | null
          empezo_con: string | null
          empezo_el: string | null
          termino: boolean | null
          termino_con: string | null
          termino_el: string | null
          salio: boolean | null
          salio_con: string | null
          salio_el: string | null
          documento: string | null
        }[]
      }
      ot_poner_al_dia_las_del_codigo: {
        Args: {
          p_codigo: string | null
        }
        Returns: number
      }
      ot_poner_al_dia_su_estado: {
        Args: {
          p_orden: string | null
          p_regla?: string | null
          p_sin_esperar?: boolean | null
        }
        Returns: string
      }
      ot_poner_al_dia_todas: {
        Args: Record<PropertyKey, never>
        Returns: {
          revisadas: number | null
          movidas: number | null
          fallaron: number | null
        }[]
      }
      ot_poner_al_dia_y_anotar: {
        Args: {
          p_orden: string | null
          p_regla?: string | null
          p_sin_esperar?: boolean | null
        }
        Returns: {
          estado: string | null
          fallo: boolean | null
        }
      }
      ot_recalcular_avance: {
        Args: {
          p_orden_id: string | null
        }
        Returns: null
      }
      ot_registrar_evento: {
        Args: {
          p_orden_id: string | null
          p_tipo: Database["public"]["Enums"]["tipo_evento_ot"] | null
          p_descripcion?: string | null
          p_datos?: Json | null
          p_etapa_id?: string | null
          p_usuario_id?: string | null
        }
        Returns: string
      }
      ot_registrar_evento_interna: {
        Args: {
          p_orden_id: string | null
          p_tipo: Database["public"]["Enums"]["tipo_evento_ot"] | null
          p_descripcion: string | null
          p_datos?: Json | null
          p_etapa_id?: string | null
          p_usuario_id?: string | null
        }
        Returns: string
      }
      ot_salida_del_vehiculo: {
        Args: {
          p_orden: string | null
        }
        Returns: {
          salida_en: string | null
        }[]
      }
      ot_sin_codigo_desde: {
        Args: {
          p_cotizacion: string | null
          p_orden: string | null
        }
        Returns: string
      }
      ot_terminada_por_administracion_el: {
        Args: {
          p_orden: string | null
          p_codigo: string | null
        }
        Returns: string
      }
      ot_terminadas_sin_etapas_del_codigo: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          codigo_interno: string | null
          ot_numero: string | null
        }[]
      }
      ot_transicion_valida: {
        Args: {
          p_origen: Database["public"]["Enums"]["estado_ot"] | null
          p_destino: Database["public"]["Enums"]["estado_ot"] | null
        }
        Returns: boolean
      }
      ots_para_enganchar: {
        Args: {
          p_cotizaciones: string[] | null
        }
        Returns: {
          cotizacion_id: string | null
          orden_id: string | null
          numero: string | null
          estado: string | null
          tipo_trabajo: string | null
          codigo_interno: string | null
          placa: string | null
          descripcion: string | null
          version: string | null
        }[]
      }
      ots_para_intercambio: {
        Args: {
          p_orden: string | null
        }
        Returns: {
          orden_id: string | null
          numero: string | null
          cliente: string | null
          cotizacion: string | null
          codigo_interno: string | null
          fecha_entrega: string | null
          version: string | null
          avance: number | null
          traba: string | null
        }[]
      }
      ots_para_logistica: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          numero: string | null
          unidad: string | null
          estado: string | null
        }[]
      }
      pagado_por_lo_que_no_llego: {
        Args: {
          p_compra: string | null
        }
        Returns: number
      }
      pago_a_cuenta_con_su_factura: {
        Args: {
          p_compra: string | null
        }
        Returns: null
      }
      pago_a_cuenta_en_marcha: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      pago_a_cuenta_reabre_el_pendiente: {
        Args: {
          p_compra: string | null
        }
        Returns: null
      }
      pago_directo_de_la_compra: {
        Args: {
          p_compra: string | null
        }
        Returns: {
          factura_id: string | null
          factura: string | null
          factura_saldo: number | null
          aplicado: number | null
          de_mas: number | null
          otra_moneda: boolean | null
          entera: boolean | null
          pagado: number | null
          devuelto: number | null
          a_mano: number | null
          a_otras: number | null
          sin_tomar: number | null
          otra_factura_id: string | null
          otra_factura: string | null
          otra_saldo: number | null
        }[]
      }
      pago_directo_de_la_factura: {
        Args: {
          p_factura: string | null
        }
        Returns: {
          compra_id: string | null
          compra: string | null
          moneda: string | null
          tomado: number | null
          tomado_a_mano: number | null
          falta: number | null
          de_mas: number | null
          otra_moneda: boolean | null
          sin_tomar: number | null
        }[]
      }
      pago_que_cancela_la_compra: {
        Args: {
          p_compra: string | null
          p_sin: string | null
        }
        Returns: {
          pago_id: string | null
          sin_completar: boolean | null
        }[]
      }
      par_de_etapas_codigo: {
        Args: {
          p_codigo: string | null
          p_juego: string | null
        }
        Returns: number
      }
      parejas_de_cambios_de_cliente: {
        Args: {
          p_cambios: string[] | null
        }
        Returns: {
          cambio_id: string | null
          pareja_id: string | null
          orden_id: string | null
          orden_numero: string | null
          vigente: boolean | null
          ve_la_ot: boolean | null
        }[]
      }
      parte_de_unidad: {
        Args: {
          p_total: number | null
          p_unidades: number | null
          p_unidad: number | null
        }
        Returns: number
      }
      partes_con_boleta_de_la_compra: {
        Args: {
          p_compra: string | null
        }
        Returns: {
          n: number | null
          monto: number | null
          pagado: number | null
        }[]
      }
      partes_con_boleta_por_pagar: {
        Args: Record<PropertyKey, never>
        Returns: {
          documento_id: string | null
          orden_compra_id: string | null
          numero: string | null
          referencia: string | null
          proveedor_id: string | null
          proveedor: string | null
          proveedor_documento: string | null
          codigo_interno: string | null
          moneda: string | null
          total_oc: number | null
          con_factura: boolean | null
          condicion_pago: string | null
          dias_credito: number | null
          boleta: string | null
          fecha_boleta: string | null
          ruta: string | null
          nombre_archivo: string | null
          monto: number | null
          pagado: number | null
          saldo: number | null
          vence: string | null
          ultimo_pago: string | null
          pagos: Json | null
        }[]
      }
      pasar_compra_a_tesoreria: {
        Args: {
          p_compra: string | null
        }
        Returns: string
      }
      pasar_subcontratista_de_tipo: {
        Args: {
          p_id: string | null
          p_tipo: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      pascua: {
        Args: {
          p_anio: number | null
        }
        Returns: string
      }
      pdf_del_cambio_de_cliente: {
        Args: {
          p_cambio: string | null
          p_version: number | null
          p_ruta_pdf: string | null
          p_nombre_pdf: string | null
          p_tamano_pdf: number | null
        }
        Returns: number
      }
      pedidos_abiertos_del_material: {
        Args: {
          p_material: string | null
          p_sin_rq?: string | null
        }
        Returns: {
          numero: string | null
          unidad_id: string | null
        }[]
      }
      pendientes_de_las_ot: {
        Args: Record<PropertyKey, never>
        Returns: {
          clase: string | null
          documento: string | null
          numero: string | null
          cliente: string | null
          trabajo: string | null
          falta_ot: boolean | null
          falta_codigo: boolean | null
          falta_fecha: boolean | null
          ot_anulada: string | null
          venta_anterior_de: string | null
          codigo_bloqueado: string | null
          desde: string | null
          dias: number | null
          total: number | null
        }[]
      }
      pendientes_entre_areas_de_mi_puesto: {
        Args: Record<PropertyKey, never>
        Returns: {
          me_tocan: number | null
          hice_seguir: number | null
        }[]
      }
      pendientes_entre_areas_que_me_tocan: {
        Args: Record<PropertyKey, never>
        Returns: {
          pendiente: string | null
        }[]
      }
      permisos_por_dia: {
        Args: Record<PropertyKey, never>
        Returns: {
          trabajador_id: string | null
          fecha: string | null
          taller: boolean | null
          horas_permiso: number | null
          justificadas: number | null
          descontadas: number | null
          ordinarias: number | null
          pagadas: number | null
          a_pagar: number | null
          por_pagar: number | null
          a_descontar: number | null
        }[]
      }
      persona_por_confirmar_para: {
        Args: {
          p_regla: string | null
          p_persona: string | null
          p_nombres: string | null
          p_apellidos: string | null
          p_origen: string | null
          p_area: string | null
          p_motivo: string | null
          p_codigo_interno: string | null
          p_si_frena: string | null
        }
        Returns: string
      }
      personal_para_evaluar: {
        Args: Record<PropertyKey, never>
        Returns: {
          trabajador_id: string | null
          nombre: string | null
          cargo: string | null
          area: string | null
          fecha_ingreso: string | null
        }[]
      }
      personas_por_confirmar_de_rrhh: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          nombres: string | null
          apellidos: string | null
          origen: string | null
          area: string | null
          registrada_por: string | null
          registrada_puesto: string | null
          creado_en: string | null
          marcas: number | null
          primera_marca: string | null
          ultima_marca: string | null
          lineas: number | null
          horas: number | null
          reportes: number | null
          primer_reporte: string | null
          ultimo_reporte: string | null
        }[]
      }
      peso_de_los_planos_del_area: {
        Args: {
          p_codigo: string | null
          p_area: string | null
        }
        Returns: number
      }
      planilla_ajuste_desde: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      planilla_al_costo: {
        Args: {
          p_planilla?: string | null
        }
        Returns: {
          planilla_id: string | null
          periodo: string | null
          persona_id: string | null
          nombre: string | null
          trabajador_id: string | null
          como: string | null
          costo: number | null
          horas: number | null
          costo_horas: number | null
          recargo: number | null
          ajuste: number | null
          codigos: number | null
          mes_con_horas: boolean | null
        }[]
      }
      planilla_diaria_archivo: {
        Args: {
          p_planilla_id: string | null
          p_ruta: string | null
        }
        Returns: string
      }
      planilla_diaria_cuentas: {
        Args: {
          p_planilla_id: string | null
        }
        Returns: {
          persona_id: string | null
          banco: string | null
          tipo_cuenta: string | null
          numero_cuenta: string | null
          cci: string | null
        }[]
      }
      planilla_diaria_fuera_por_recibo: {
        Args: Record<PropertyKey, never>
        Returns: {
          trabajador_id: string | null
          nombre: string | null
          horas: number | null
          desde: string | null
          hasta: string | null
        }[]
      }
      planilla_diaria_guardar_reglas: {
        Args: {
          p_id: string | null
          p_rige_desde: string | null
          p_recargo_descanso: number | null
          p_descanso_con_faltas: string | null
          p_mes_incompleto: string | null
        }
        Returns: string
      }
      planilla_diaria_pendiente: {
        Args: Record<PropertyKey, never>
        Returns: {
          trabajador_id: string | null
          fecha: string | null
          concepto: string | null
          horas: number | null
          horas_tramo1: number | null
          horas_tramo2: number | null
          decision_id: string | null
        }[]
      }
      planilla_diaria_por_enviar: {
        Args: Record<PropertyKey, never>
        Returns: {
          trabajador_id: string | null
          nombre: string | null
          cargo: string | null
          fecha: string | null
          concepto: string | null
          horas: number | null
          horas_tramo1: number | null
          horas_tramo2: number | null
          remuneracion_mensual: number | null
          dia_de_descanso: boolean | null
        }[]
      }
      planilla_diaria_ultimo_dia_pagado: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      planilla_diaria_validado_sin_pagar: {
        Args: Record<PropertyKey, never>
        Returns: {
          trabajador_id: string | null
          fecha: string | null
          concepto: string | null
          horas: number | null
          horas_tramo1: number | null
          horas_tramo2: number | null
          decision_id: string | null
        }[]
      }
      planilla_lo_que_falta: {
        Args: {
          p_planilla: string | null
        }
        Returns: {
          clase: string | null
          documento: string | null
          fecha: string | null
          nombre: string | null
          detalle: string | null
          desde: string | null
          dias: number | null
        }[]
      }
      plano_pdf_subido: {
        Args: {
          p_ruta: string | null
          p_nombre_archivo: string | null
        }
        Returns: number
      }
      plantilla_de_la_carroceria: {
        Args: {
          p_tipo: string | null
        }
        Returns: string
      }
      plantillas_de_ficha_para_la_ot: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          nombre: string | null
          descripcion: string | null
          predeterminada: boolean | null
          tipo_carroceria_id: string | null
          carroceria: string | null
          tipo_unidad: string | null
          lineas: number | null
          accesorios: number | null
        }[]
      }
      plazos_de_compras: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          documento: string | null
          esperada: string | null
          llego_en: string | null
          completa_en: string | null
          dias_atraso: number | null
          atrasada: boolean | null
          por_llegar: Json | null
          por_validar: boolean | null
        }[]
      }
      plazos_de_compras_calculados: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          documento: string | null
          original: string | null
          esperada: string | null
          vigente: boolean | null
          llego_en: string | null
          llego_todo_en: string | null
          completa_en: string | null
          por_llegar: Json | null
          por_validar: boolean | null
        }[]
      }
      plazos_de_servicios: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          documento: string | null
          esperada: string | null
          completa_en: string | null
          dias_atraso: number | null
          atrasada: boolean | null
        }[]
      }
      poner_cliente_a_orden: {
        Args: {
          p_orden: string | null
          p_cliente: string | null
        }
        Returns: null
      }
      poner_imagen_de_codigo: {
        Args: {
          p_codigo: string | null
          p_ruta: string | null
          p_antes: string | null
          p_pdf: string | null
        }
        Returns: string
      }
      poner_unidad_del_material: {
        Args: {
          p_material: string | null
          p_unidad: string | null
        }
        Returns: null
      }
      por_que_sigue_el_material: {
        Args: {
          p_material: string | null
          p_unidad: string | null
          p_retirar: boolean | null
        }
        Returns: string
      }
      precio_de_salida: {
        Args: {
          p_material: string | null
          p_en: string | null
          p_precio?: number | null
          p_moneda?: string | null
          p_salida?: string | null
        }
        Returns: {
          precio: number | null
          moneda: string | null
          origen: string | null
        }[]
      }
      precios_anteriores_de_compras: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          orden_compra_id: string | null
          material_id: string | null
          descripcion: string | null
          unidad: string | null
          moneda: string | null
          precio: number | null
          mismo_precio: number | null
          mismo_oc: string | null
          mismo_en: string | null
          otro_precio: number | null
          otro_oc: string | null
          otro_proveedor: string | null
          otro_en: string | null
        }[]
      }
      prestado_de_la_linea_de_compra: {
        Args: {
          p_detalle: string | null
          p_hasta: string | null
        }
        Returns: {
          linea_id: string | null
          fuera: number | null
          fuera_antes: number | null
          ya_repuesto: number | null
          fuera_seguro: number | null
        }[]
      }
      prestamo_cerrar_con_su_rq: {
        Args: {
          p_rq: string | null
        }
        Returns: number
      }
      prestamos_abiertos: {
        Args: {
          p_materiales: string[] | null
        }
        Returns: {
          prestamo_id: string | null
          material_id: string | null
          cantidad: number | null
          codigo_dueno: string | null
          codigo_destino: string | null
          estado: string | null
          registrado_en: string | null
        }[]
      }
      presupuesto_ot: {
        Args: {
          p_orden: string | null
        }
        Returns: {
          presupuesto_pen: number | null
          origen: string | null
          motivo: string | null
          fijado_en: string | null
          fijado_por: string | null
          utilidad_pct: number | null
          precio_neto_pen: number | null
          costo_pen: number | null
          consumido_pct: number | null
          avance_pct: number | null
          margen_pct: number | null
          semaforo: string | null
          costo_incompleto: boolean | null
        }[]
      }
      probar_aviso_en_el_celular: {
        Args: {
          p_endpoint: string | null
        }
        Returns: string
      }
      produccion_siguiente_numero: {
        Args: {
          p_tipo: Database["public"]["Enums"]["tipo_correlativo"] | null
          p_sede: string | null
        }
        Returns: string
      }
      programar_etapa_administracion: {
        Args: {
          p_etapa_id: string | null
          p_inicio: string | null
          p_fin: string | null
        }
        Returns: string
      }
      programar_etapas_ot: {
        Args: {
          p_orden_id: string | null
        }
        Returns: number
      }
      programar_recojo: {
        Args: {
          p_compra: string | null
          p_peso: number | null
          p_posicion?: number | null
        }
        Returns: number
      }
      proponer_material_de_area: {
        Args: {
          p_orden: string | null
          p_plano: string | null
          p_material: string | null
          p_cantidad: number | null
          p_observacion?: string | null
        }
        Returns: string
      }
      proponer_material_nuevo_de_area: {
        Args: {
          p_id: string | null
          p_orden: string | null
          p_plano: string | null
          p_descripcion: string | null
          p_categoria: string | null
          p_unidad: string | null
          p_cantidad: number | null
          p_especificacion?: string | null
        }
        Returns: string
      }
      proveedor_de_oficina: {
        Args: {
          p_proveedor: string | null
          p_de_oficina: boolean | null
        }
        Returns: {
          id: string | null
          razon_social: string | null
          de_administracion: boolean | null
          de_logistica: boolean | null
        }[]
      }
      proveedor_tiene_cuenta: {
        Args: {
          p_proveedor: string | null
        }
        Returns: boolean
      }
      proveedores_de_materiales: {
        Args: Record<PropertyKey, never>
        Returns: {
          material_id: string | null
          proveedor: string | null
          proveedor_id: string | null
          orden: string | null
          comprado_en: string | null
          del_catalogo: string | null
        }[]
      }
      pruebas_abrir: {
        Args: {
          p_motivo: string | null
          p_cuentas?: string[] | null
        }
        Returns: string
      }
      pruebas_limpiar: {
        Args: {
          p_lote: string | null
        }
        Returns: Json
      }
      puede_adjuntar_documento_servicio: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      puede_anotar_conformidad: {
        Args: {
          p_rq: string | null
        }
        Returns: boolean
      }
      puede_armar_hoja_de_area: {
        Args: {
          p_area_id: string | null
        }
        Returns: boolean
      }
      puede_cancelar_la_venta: {
        Args: {
          p_cotizacion: string | null
        }
        Returns: boolean
      }
      puede_editar_tarea_ot: {
        Args: {
          p_orden_id: string | null
          p_area_id: string | null
        }
        Returns: boolean
      }
      puede_evaluar_desempeno: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      puede_hoja_de_actividad: {
        Args: {
          p_actividad_id: string | null
        }
        Returns: boolean
      }
      puede_hoja_de_area: {
        Args: {
          p_area_id: string | null
        }
        Returns: boolean
      }
      puede_llevar_documento_unidad: {
        Args: {
          p_clase: string | null
        }
        Returns: boolean
      }
      puede_llevar_rxh_personal: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      puede_pagar_rxh_personal: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      puede_tocar_etapa: {
        Args: {
          p_etapa: string | null
        }
        Returns: boolean
      }
      puede_ver_area_material: {
        Args: {
          p_area: string | null
        }
        Returns: boolean
      }
      puede_ver_cambio_de_accesorios: {
        Args: {
          p_cambio: string | null
        }
        Returns: boolean
      }
      puede_ver_cambio_de_cliente: {
        Args: {
          p_cambio: string | null
        }
        Returns: boolean
      }
      puede_ver_codigos_de_diseno: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      puede_ver_compra: {
        Args: {
          p_requerimiento: string | null
        }
        Returns: boolean
      }
      puede_ver_compra_por_su_area: {
        Args: {
          p_compra: string | null
        }
        Returns: boolean
      }
      puede_ver_dxf: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      puede_ver_ficha_de_orden: {
        Args: {
          p_orden: string | null
        }
        Returns: boolean
      }
      puede_ver_ficha_tecnica: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      puede_ver_hoja_de_area: {
        Args: {
          p_area: string | null
        }
        Returns: boolean
      }
      puede_ver_los_reclamos_de_garantia: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      puede_ver_objetivos_del_area: {
        Args: {
          p_area: string | null
        }
        Returns: boolean
      }
      puede_ver_orden: {
        Args: {
          p_orden_id: string | null
        }
        Returns: boolean
      }
      puede_ver_pdf_ot: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      puede_ver_planilla_diaria: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      puede_ver_plano_tecnico: {
        Args: {
          p_id: string | null
        }
        Returns: boolean
      }
      puede_ver_recibo_de_mano_obra: {
        Args: {
          p_recibo: string | null
        }
        Returns: boolean
      }
      puede_ver_reportes_ssoma: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      puede_ver_requerimientos: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      puede_ver_responsables_de_etapa: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      puede_ver_subcontrato_de_mano_obra: {
        Args: {
          p_subcontrato: string | null
        }
        Returns: boolean
      }
      puede_ver_subcontratos: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      puede_ver_toda_la_calidad: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      puede_ver_todas_las_averias: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      puede_ver_todos_los_requerimientos: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      puede_ver_trabajadores: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      puede_ver_version_plano: {
        Args: {
          p_id: string | null
        }
        Returns: boolean
      }
      puesto: {
        Args: {
          u: string | null
        }
        Returns: string
      }
      puesto_de: {
        Args: {
          p_usuario: string | null
        }
        Returns: string
      }
      que_cambio_en_el_servicio: {
        Args: {
          p_id: string | null
          p_visto: Json | null
        }
        Returns: string
      }
      que_cambio_en_la_compra: {
        Args: {
          p_compra: string | null
          p_visto: Json | null
        }
        Returns: string
      }
      quien_registro_la_puede_cancelar: {
        Args: {
          p_cotizacion: string | null
        }
        Returns: boolean
      }
      quien_sigue_con_esto: {
        Args: {
          p_usuario: string | null
          p_permiso: string | null
        }
        Returns: {
          id: string | null
        }[]
      }
      quien_subio_y_quien_leyo: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          tipo: string | null
          clave: string | null
          subido_por: string | null
          subido_en: string | null
          area: string | null
          area_nombre: string | null
          destinatarios: number | null
          leidos: number | null
          primera_lectura: string | null
          ultima_lectura: string | null
        }[]
      }
      quitar_aparato_de_avisos: {
        Args: {
          p_endpoint: string | null
        }
        Returns: boolean
      }
      quitar_aparato_de_avisos_por_id: {
        Args: {
          p_id: string | null
        }
        Returns: boolean
      }
      quitar_area_que_no_lleva: {
        Args: {
          p_id: string | null
        }
        Returns: string
      }
      quitar_descuento_nota_credito: {
        Args: {
          p_pago: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      quitar_dxf_codigo: {
        Args: {
          p_id: string | null
        }
        Returns: string
      }
      quitar_dxf_envio: {
        Args: {
          p_envio: string | null
        }
        Returns: number
      }
      quitar_etapa_codigo: {
        Args: {
          p_id: string | null
        }
        Returns: string
      }
      quitar_imagen_de_codigo: {
        Args: {
          p_codigo: string | null
          p_ruta: string | null
        }
        Returns: string
      }
      quitar_material_codigo: {
        Args: {
          p_id: string | null
        }
        Returns: string
      }
      quitar_persona_de_planilla: {
        Args: {
          p_persona: string | null
        }
        Returns: string
      }
      quitar_planilla_en_borrador: {
        Args: {
          p_planilla: string | null
        }
        Returns: string
      }
      quitar_recojo_de_la_lista: {
        Args: {
          p_compra: string | null
        }
        Returns: string
      }
      quitar_responsable_de_etapa: {
        Args: {
          p_etapa: string | null
        }
        Returns: boolean
      }
      reabrir_avisos_del_metrado: {
        Args: {
          p_requerimiento: string | null
          p_material: string | null
          p_metrado_que_bajo: number | null
          p_cantidad_que_subio: number | null
          p_linea?: string | null
        }
        Returns: null
      }
      reabrir_costeo_codigo: {
        Args: {
          p_codigo: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      reabrir_dia_caja: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      reabrir_rq_por_lo_devuelto: {
        Args: {
          p_detalle: string | null
          p_neto_antes: number | null
          p_neto_despues: number | null
          p_compra: string | null
        }
        Returns: null
      }
      recalcular_etapa_desde_actividades: {
        Args: {
          p_etapa_id: string | null
        }
        Returns: null
      }
      recalcular_monto_pen_de_compras: {
        Args: {
          p_fecha: string | null
          p_venta_vieja: number | null
          p_venta_nueva: number | null
        }
        Returns: number
      }
      recalcular_monto_pen_de_servicios: {
        Args: {
          p_fecha: string | null
          p_venta_vieja: number | null
          p_venta_nueva: number | null
        }
        Returns: number
      }
      recargo_del_descanso: {
        Args: {
          p_dia: string | null
        }
        Returns: number
      }
      rechazar_compra: {
        Args: {
          p_compra: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      rechazar_orden_servicio: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      recibir_compra_del_area: {
        Args: {
          p_compra: string | null
        }
        Returns: string
      }
      recibir_plano_codigo: {
        Args: {
          p_revision: string | null
        }
        Returns: string
      }
      recibir_reposicion: {
        Args: {
          p_id: string | null
          p_devolucion: string | null
          p_cantidad: number | null
          p_documento: string | null
        }
        Returns: string
      }
      recibir_version_plano: {
        Args: {
          p_id: string | null
        }
        Returns: string
      }
      recojo_anotar_fotos: {
        Args: {
          p_compra: string | null
          p_fotos: Json | null
        }
        Returns: null
      }
      recojo_fotos_en_gestion: {
        Args: Record<PropertyKey, never>
        Returns: {
          orden_compra_id: string | null
          orden: number | null
          ruta: string | null
        }[]
      }
      recojos_no_logrados_en_gestion: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          orden_compra_id: string | null
          motivo: string | null
          registrado_en: string | null
          salio_en: string | null
          registrado_por_nombre: string | null
        }[]
      }
      recomprar_lo_devuelto: {
        Args: {
          p_detalle: string | null
          p_devolucion: string | null
        }
        Returns: number
      }
      recorrido_de_averias: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          documento: string | null
          orden: number | null
          paso: string | null
          situacion: string | null
          puesto: string | null
          en: string | null
          dias: number | null
          espera: string | null
          detalle: string | null
        }[]
      }
      recorrido_de_cotizaciones: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          documento: string | null
          orden: number | null
          paso: string | null
          situacion: string | null
          puesto: string | null
          en: string | null
          dias: number | null
          espera: string | null
          detalle: string | null
          unidad: number | null
          unidades: number | null
        }[]
      }
      recorrido_de_informes_diseno: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          documento: string | null
          orden: number | null
          paso: string | null
          situacion: string | null
          puesto: string | null
          en: string | null
          dias: number | null
          espera: string | null
          detalle: string | null
        }[]
      }
      recorrido_de_ordenes_compra: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          documento: string | null
          orden: number | null
          paso: string | null
          situacion: string | null
          puesto: string | null
          en: string | null
          dias: number | null
          espera: string | null
          detalle: string | null
        }[]
      }
      recorrido_de_ordenes_servicio: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          documento: string | null
          orden: number | null
          paso: string | null
          situacion: string | null
          puesto: string | null
          en: string | null
          dias: number | null
          espera: string | null
          detalle: string | null
        }[]
      }
      recorrido_de_planillas: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          documento: string | null
          orden: number | null
          paso: string | null
          situacion: string | null
          puesto: string | null
          en: string | null
          dias: number | null
          espera: string | null
          detalle: string | null
        }[]
      }
      recorrido_de_reportes_diarios: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          documento: string | null
          orden: number | null
          paso: string | null
          situacion: string | null
          puesto: string | null
          en: string | null
          dias: number | null
          espera: string | null
          detalle: string | null
        }[]
      }
      recorrido_de_requerimientos: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          documento: string | null
          orden: number | null
          paso: string | null
          situacion: string | null
          puesto: string | null
          en: string | null
          dias: number | null
          espera: string | null
          detalle: string | null
        }[]
      }
      recortar_para_aviso: {
        Args: {
          p_texto: string | null
        }
        Returns: string
      }
      reemplazar_etapas_historicas: {
        Args: {
          p_orden_id: string | null
          p_config: Json | null
          p_etapa_actividad: string | null
        }
        Returns: number
      }
      registrar_ajustes_de_inventario: {
        Args: {
          p_lote: string | null
          p_clase: string | null
          p_nota: string | null
          p_cambios: Json | null
        }
        Returns: number
      }
      registrar_cobro_factura: {
        Args: {
          p_id: string | null
          p_factura: string | null
          p_fecha: string | null
          p_monto: number | null
          p_cancela: boolean | null
          p_operacion: string | null
          p_ruta: string | null
          p_caja: string | null
          p_monto_cuenta: number | null
        }
        Returns: string
      }
      registrar_conteo_almacen: {
        Args: {
          p_id: string | null
          p_material: string | null
          p_cantidad_fisica: number | null
          p_motivo: string | null
        }
        Returns: string
      }
      registrar_conteo_con_unidad: {
        Args: {
          p_id: string | null
          p_material: string | null
          p_unidad: string | null
          p_cantidad_fisica: number | null
          p_motivo: string | null
        }
        Returns: string
      }
      registrar_correccion: {
        Args: {
          p_id: string | null
          p_documento: string | null
          p_documento_id: string | null
          p_numero: string | null
          p_motivo: string | null
          p_ruta: string | null
          p_nombre: string | null
          p_antes: Json | null
          p_despues: Json | null
        }
        Returns: null
      }
      registrar_devolucion_compra: {
        Args: {
          p_id: string | null
          p_orden_compra: string | null
          p_fecha: string | null
          p_monto: number | null
          p_operacion: string | null
          p_ruta: string | null
          p_caja: string | null
          p_monto_cuenta: number | null
          p_deja_pagada: boolean | null
        }
        Returns: string
      }
      registrar_dxf_codigo: {
        Args: {
          p_id: string | null
          p_codigo: string | null
          p_descripcion: string | null
          p_nombre_archivo: string | null
          p_envio: string | null
        }
        Returns: string
      }
      registrar_evento_ot: {
        Args: {
          p_orden_id: string | null
          p_tipo_evento: Database["public"]["Enums"]["tipo_evento_ot"] | null
          p_descripcion: string | null
          p_datos?: Json | null
        }
        Returns: string
      }
      registrar_factura_venta: {
        Args: {
          p_id: string | null
          p_cotizacion: string | null
          p_numero: string | null
          p_fecha_emision: string | null
          p_fecha_vencimiento: string | null
          p_moneda: string | null
          p_total: number | null
          p_concepto: string | null
          p_ruta: string | null
          p_nombre_archivo: string | null
        }
        Returns: string
      }
      registrar_factura_venta_de_unidad: {
        Args: {
          p_id: string | null
          p_cotizacion: string | null
          p_numero: string | null
          p_fecha_emision: string | null
          p_fecha_vencimiento: string | null
          p_moneda: string | null
          p_total: number | null
          p_concepto: string | null
          p_ruta: string | null
          p_nombre_archivo: string | null
          p_unidad: number | null
        }
        Returns: string
      }
      registrar_gasto_del_mes: {
        Args: {
          p_id: string | null
          p_periodo: string | null
          p_fecha_pago: string | null
          p_concepto: string | null
          p_descripcion: string | null
          p_monto: number | null
          p_moneda: string | null
          p_comprobante_ruta: string | null
          p_comprobante_nombre: string | null
          p_caja: string | null
          p_monto_cuenta: number | null
        }
        Returns: string
      }
      registrar_gasto_general: {
        Args: {
          p_id: string | null
          p_periodo: string | null
          p_concepto: string | null
          p_descripcion: string | null
          p_monto: number | null
          p_moneda: string | null
          p_reparto: string | null
          p_tasa: number | null
        }
        Returns: string
      }
      registrar_ingreso_almacen: {
        Args: {
          p_id: string | null
          p_material: string | null
          p_cantidad: number | null
          p_origen: string | null
          p_documento: string | null
          p_precio: number | null
          p_moneda: string | null
          p_devolucion?: string | null
        }
        Returns: string
      }
      registrar_ingreso_con_unidad: {
        Args: {
          p_id: string | null
          p_material: string | null
          p_unidad: string | null
          p_cantidad: number | null
          p_origen: string | null
          p_documento: string | null
          p_precio: number | null
          p_moneda: string | null
        }
        Returns: string
      }
      registrar_ingreso_material_libre: {
        Args: {
          p_id: string | null
          p_material_nuevo: string | null
          p_descripcion: string | null
          p_unidad: string | null
          p_cantidad: number | null
          p_origen: string | null
          p_documento: string | null
          p_precio: number | null
          p_moneda: string | null
        }
        Returns: string
      }
      registrar_ingreso_planilla: {
        Args: {
          p_id: string | null
          p_material: string | null
          p_cantidad: number | null
          p_origen: string | null
          p_documento: string | null
          p_precio: number | null
          p_moneda: string | null
          p_fecha: string | null
        }
        Returns: string
      }
      registrar_ingreso_planilla_libre: {
        Args: {
          p_id: string | null
          p_material: string | null
          p_material_nuevo: string | null
          p_descripcion: string | null
          p_unidad: string | null
          p_cantidad: number | null
          p_origen: string | null
          p_documento: string | null
          p_precio: number | null
          p_moneda: string | null
          p_fecha: string | null
        }
        Returns: string
      }
      registrar_ingreso_vehiculo: {
        Args: {
          p_id: string | null
          p_placa: string | null
          p_chasis: string | null
          p_codigo_interno: string | null
          p_unidad: string | null
          p_empresa: string | null
          p_motivo: string | null
          p_ingreso_en: string | null
          p_observacion: string | null
          p_fotos: Json | null
          p_orden: string | null
        }
        Returns: string
      }
      registrar_insumo_de_oficina: {
        Args: {
          p_id: string | null
          p_descripcion: string | null
          p_tipo: string | null
          p_categoria_id: string | null
          p_unidad_id: string | null
        }
        Returns: {
          material_id: string | null
          ya_estaba: boolean | null
          codigo: string | null
          descripcion: string | null
          unidad: string | null
        }[]
      }
      registrar_movimiento_caja: {
        Args: {
          p_id: string | null
          p_caja_id: string | null
          p_fecha: string | null
          p_tipo: string | null
          p_monto: number | null
          p_descripcion: string | null
          p_codigo_interno: string | null
          p_operacion: string | null
          p_tipo_cambio: number | null
        }
        Returns: string
      }
      registrar_nota_credito: {
        Args: {
          p_id: string | null
          p_factura: string | null
          p_numero: string | null
          p_fecha: string | null
          p_monto: number | null
          p_tipo: string | null
          p_devolucion: string | null
          p_motivo: string | null
          p_ruta: string | null
        }
        Returns: string
      }
      registrar_orden_sin_cotizacion: {
        Args: {
          p_orden: string | null
          p_numero: string | null
          p_cliente: string | null
          p_unidad: string | null
          p_sede: string | null
          p_tipo_carroceria: string | null
          p_tipo_trabajo: Database["public"]["Enums"]["tipo_trabajo_ot"] | null
          p_prioridad: Database["public"]["Enums"]["prioridad_ot"] | null
          p_descripcion: string | null
          p_especificaciones: string | null
          p_inicio: string | null
          p_fin: string | null
          p_entrega: string | null
          p_responsable: string | null
          p_observaciones: string | null
          p_ruta_pdf: string | null
          p_nombre_pdf: string | null
          p_tamano_pdf: number | null
        }
        Returns: string
      }
      registrar_pago_compra: {
        Args: {
          p_id: string | null
          p_orden_compra: string | null
          p_fecha_pago: string | null
          p_monto: number | null
          p_cancela: boolean | null
          p_operacion: string | null
          p_comprobante: string | null
          p_ruta: string | null
          p_caja: string | null
          p_monto_cuenta: number | null
        }
        Returns: string
      }
      registrar_pago_factura: {
        Args: {
          p_id: string | null
          p_adquisicion: string | null
          p_fecha: string | null
          p_monto: number | null
          p_referencia: string | null
          p_ruta: string | null
          p_caja: string | null
          p_monto_cuenta: number | null
        }
        Returns: string
      }
      registrar_pago_parte_con_boleta: {
        Args: {
          p_id: string | null
          p_documento: string | null
          p_fecha_pago: string | null
          p_monto: number | null
          p_operacion: string | null
          p_ruta: string | null
          p_caja: string | null
          p_monto_cuenta: number | null
        }
        Returns: string
      }
      registrar_pago_planilla_diaria: {
        Args: {
          p_id: string | null
          p_planilla_id: string | null
          p_personas: string[] | null
          p_fecha_pago: string | null
          p_operacion: string | null
          p_ruta: string | null
          p_caja: string | null
          p_monto_cuenta: number | null
        }
        Returns: string
      }
      registrar_pago_recibo_honorarios: {
        Args: {
          p_id: string | null
          p_recibo_id: string | null
          p_fecha_pago: string | null
          p_operacion: string | null
          p_ruta: string | null
          p_caja: string | null
          p_monto_cuenta: number | null
        }
        Returns: string
      }
      registrar_pago_servicio: {
        Args: {
          p_id: string | null
          p_orden_servicio: string | null
          p_fecha_pago: string | null
          p_monto: number | null
          p_cancela: boolean | null
          p_operacion: string | null
          p_comprobante: string | null
          p_ruta: string | null
          p_caja: string | null
          p_monto_cuenta: number | null
          p_destino: string | null
        }
        Returns: string
      }
      registrar_plano_codigo: {
        Args: {
          p_plano: string | null
          p_revision: string | null
          p_codigo: string | null
          p_numero: string | null
          p_nombre: string | null
          p_area: string | null
          p_observacion: string | null
          p_nombre_archivo: string | null
          p_peso: number | null
        }
        Returns: string
      }
      registrar_prestamo_entre_codigos: {
        Args: {
          p_id: string | null
          p_material: string | null
          p_cantidad: number | null
          p_unidad: string | null
          p_codigo: string | null
          p_motivo: string | null
          p_recibe: string | null
          p_foto: string | null
          p_requerimiento_linea: string | null
          p_duenos: Json | null
          p_motivo_prestamo: string | null
        }
        Returns: string
      }
      registrar_recepcion_material: {
        Args: {
          p_id: string | null
          p_orden_compra_detalle_id: string | null
          p_cantidad: number | null
          p_documento_referencia: string | null
        }
        Returns: string
      }
      registrar_recibo_honorarios: {
        Args: {
          p_id: string | null
          p_subcontrato_id: string | null
          p_numero: string | null
          p_fecha_emision: string | null
          p_concepto: string | null
          p_monto_bruto: number | null
          p_retencion: boolean | null
          p_ruta: string | null
        }
        Returns: string
      }
      registrar_reembolso_nota_credito: {
        Args: {
          p_id: string | null
          p_nota: string | null
          p_fecha: string | null
          p_monto: number | null
          p_operacion: string | null
          p_ruta: string | null
          p_caja: string | null
          p_monto_cuenta: number | null
        }
        Returns: string
      }
      registrar_reporte_corregido: {
        Args: {
          p_reemplaza: string | null
          p_id: string | null
          p_fecha: string | null
          p_codigo_interno: string | null
          p_asunto: string | null
          p_descripcion: string | null
          p_trabajos: Json | null
          p_personal_general: Json | null
          p_fotos: Json | null
          p_plan_siguiente: string | null
        }
        Returns: string
      }
      registrar_reporte_diario: {
        Args: {
          p_id: string | null
          p_fecha: string | null
          p_codigo_interno: string | null
          p_asunto: string | null
          p_descripcion: string | null
          p_trabajos: Json | null
          p_personal_general?: Json | null
          p_fotos?: Json | null
        }
        Returns: string
      }
      registrar_reportes_diarios: {
        Args: {
          p_fecha: string | null
          p_asunto: string | null
          p_descripcion: string | null
          p_codigos: Json | null
          p_plan_siguiente: string | null
        }
        Returns: string[]
      }
      registrar_rq_de_reposicion: {
        Args: {
          p_prestamo: string | null
          p_id: string | null
          p_area_id: string | null
          p_justificacion: string | null
          p_fecha_requerida: string | null
        }
        Returns: string
      }
      registrar_salida_al_arenado: {
        Args: {
          p_id: string | null
          p_salida_en: string | null
          p_observacion: string | null
          p_fotos: Json | null
        }
        Returns: string
      }
      registrar_salida_almacen: {
        Args: {
          p_id: string | null
          p_material: string | null
          p_cantidad: number | null
          p_unidad: string | null
          p_codigo: string | null
          p_motivo: string | null
          p_recibe: string | null
          p_foto: string | null
        }
        Returns: string
      }
      registrar_salida_fisica: {
        Args: {
          p_entrega: string | null
          p_constancia: string | null
        }
        Returns: string
      }
      registrar_salida_material: {
        Args: {
          p_id: string | null
          p_material: string | null
          p_cantidad: number | null
          p_unidad: string | null
          p_codigo: string | null
          p_motivo: string | null
          p_recibe: string | null
          p_foto: string | null
          p_requerimiento_linea: string | null
        }
        Returns: string
      }
      registrar_salida_planilla: {
        Args: {
          p_id: string | null
          p_material: string | null
          p_cantidad: number | null
          p_codigo: string | null
          p_motivo: string | null
          p_recibe: string | null
          p_foto: string | null
          p_fecha: string | null
        }
        Returns: string
      }
      registrar_salida_vehiculo: {
        Args: {
          p_id: string | null
          p_salida_en: string | null
          p_observacion: string | null
          p_fotos: Json | null
        }
        Returns: string
      }
      registrar_subcontrato: {
        Args: {
          p_id: string | null
          p_subcontratista_id: string | null
          p_codigo_interno: string | null
          p_descripcion: string | null
          p_moneda: string | null
          p_monto: number | null
          p_fecha_inicio: string | null
          p_fecha_fin: string | null
          p_area: string | null
        }
        Returns: string
      }
      registrar_subcontrato_de_tipo: {
        Args: {
          p_tipo: string | null
          p_id: string | null
          p_subcontratista_id: string | null
          p_codigo_interno: string | null
          p_descripcion: string | null
          p_moneda: string | null
          p_monto: number | null
          p_fecha_inicio: string | null
          p_fecha_fin: string | null
          p_area: string | null
        }
        Returns: string
      }
      registrar_subcontrato_mano_obra: {
        Args: {
          p_id: string | null
          p_subcontratista_id: string | null
          p_codigo_interno: string | null
          p_descripcion: string | null
          p_moneda: string | null
          p_monto: number | null
          p_fecha_inicio: string | null
          p_fecha_fin: string | null
          p_area: string | null
        }
        Returns: string
      }
      registrar_transferencia_caja: {
        Args: {
          p_id: string | null
          p_origen: string | null
          p_destino: string | null
          p_fecha: string | null
          p_monto: number | null
          p_monto_destino: number | null
          p_descripcion: string | null
          p_operacion: string | null
        }
        Returns: string
      }
      registrar_version_plano: {
        Args: {
          p_id: string | null
          p_plano: string | null
          p_area: string | null
          p_nombre: string | null
        }
        Returns: string
      }
      registrar_version_plano_con_nota: {
        Args: {
          p_id: string | null
          p_plano: string | null
          p_area: string | null
          p_nombre: string | null
          p_nota: string | null
        }
        Returns: string
      }
      reglas_de_la_planilla: {
        Args: {
          p_dia: string | null
        }
        Returns: {
          recargo_descanso: number | null
          descanso_con_faltas: string | null
          mes_incompleto: string | null
        }[]
      }
      rehacer_para_quien_es_la_compra: {
        Args: {
          p_compra: string | null
        }
        Returns: null
      }
      renglon_rige_en: {
        Args: {
          p_vigente_desde: string | null
          p_retirado_desde: string | null
          p_mes: string | null
        }
        Returns: boolean
      }
      repartir_lo_que_compra: {
        Args: {
          p_detalle: string | null
          p_resto: string | null
        }
        Returns: boolean
      }
      repartir_planilla_en_partes_iguales: {
        Args: {
          p_planilla: string | null
          p_personas: string[] | null
          p_ordenes: string[] | null
        }
        Returns: number
      }
      reparto_de_la_linea_de_compra: {
        Args: {
          p_detalle: string | null
          p_neto: number | null
          p_antes: boolean | null
          p_hasta: string | null
        }
        Returns: {
          linea_id: string | null
          requerimiento_id: string | null
          falta: number | null
          entregado: number | null
          llegado: number | null
        }[]
      }
      reporte_diario_agregar_persona: {
        Args: {
          p_reporte: string | null
          p_trabajo_id: string | null
          p_labor: string | null
          p_persona: Json | null
        }
        Returns: null
      }
      reporte_diario_agregar_por_confirmar: {
        Args: {
          p_reporte: string | null
          p_trabajo_id: string | null
          p_labor: string | null
          p_persona: Json | null
        }
        Returns: null
      }
      reporte_diario_anotar_plan: {
        Args: {
          p_ids: string[] | null
          p_plan: string | null
        }
        Returns: null
      }
      reporte_diario_estado: {
        Args: {
          p: string | null
        }
        Returns: string
      }
      reporte_diario_insertar: {
        Args: {
          p_id: string | null
          p_fecha: string | null
          p_codigo_interno: string | null
          p_asunto: string | null
          p_descripcion: string | null
          p_trabajos: Json | null
          p_personal_general: Json | null
          p_fotos: Json | null
          p_reemplaza: string | null
        }
        Returns: string
      }
      reporte_diario_opciones: {
        Args: {
          p_codigo: string | null
          p_corrige?: string | null
          p_fecha?: string | null
        }
        Returns: {
          tipo: string | null
          id: string | null
          etiqueta: string | null
          area: string | null
          avance: number | null
          ultima_fecha: string | null
          peso: number | null
          tope: number | null
          tope_fecha: string | null
        }[]
      }
      reporte_diario_personal_disponible: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          nombres: string | null
          apellidos: string | null
          cargo: string | null
          area_id: string | null
          area: string | null
        }[]
      }
      reporte_diario_plan_valido: {
        Args: {
          p_plan: string | null
        }
        Returns: string
      }
      reposicion_de_stock: {
        Args: Record<PropertyKey, never>
        Returns: {
          material_id: string | null
          codigo: string | null
          descripcion: string | null
          unidad: string | null
          almacen: string | null
          categoria: string | null
          existencia: number | null
          libre: number | null
          en_camino: number | null
          en_camino_ocs: string | null
          por_aprobar: number | null
          por_aprobar_ocs: string | null
          stock_minimo: number | null
          compra_por_mayor: number | null
          salio_90_dias: number | null
          comprar: number | null
        }[]
      }
      requerimientos_entre_areas: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          requerimiento: string | null
          regla: string | null
          modo: string | null
          dias_de_espera: number | null
          desde: string | null
          dias_habiles: number | null
          sigue_el: string | null
          puede_seguir: boolean | null
          siguio: boolean | null
        }[]
      }
      requerimientos_por_autorizar: {
        Args: Record<PropertyKey, never>
        Returns: {
          requerimiento_id: string | null
        }[]
      }
      resolver_observacion_ot: {
        Args: {
          p_id: string | null
          p_resolucion: string | null
        }
        Returns: string
      }
      resolver_propuesta_material: {
        Args: {
          p_detalle: string | null
          p_aprobar: boolean | null
        }
        Returns: string
      }
      resolver_revision_diseno: {
        Args: {
          p_version: string | null
          p_aprobar: boolean | null
          p_observacion?: string | null
        }
        Returns: string
      }
      responder_revision_salida: {
        Args: {
          p_id: string | null
          p_estado: string | null
          p_respuesta: string | null
        }
        Returns: string
      }
      responsable_del_area: {
        Args: {
          p_codigo: string | null
        }
        Returns: string
      }
      responsables_de_etapas: {
        Args: {
          p_codigo?: string | null
        }
        Returns: {
          etapa_id: string | null
          codigo: string | null
          trabajador_id: string | null
          nombre: string | null
          area: string | null
          asignado_en: string | null
        }[]
      }
      restar_dias_habiles: {
        Args: {
          p_desde: string | null
          p_dias: number | null
        }
        Returns: string
      }
      resultados_facturas_calculado: {
        Args: {
          p_hasta: string | null
        }
        Returns: {
          parte_id: string | null
          factura_id: string | null
          codigo: string | null
          fecha: string | null
          cliente: string | null
          numero: string | null
          moneda: string | null
          monto: number | null
          sin_igv: number | null
          cambio: number | null
          soles: number | null
          parte_del_costo: number | null
          sin_precio_de_venta: boolean | null
          cotizacion: string | null
          unidad: number | null
          unidades: number | null
          sin_medida: boolean | null
        }[]
      }
      resultados_metal_work: {
        Args: {
          p_desde: string | null
          p_hasta: string | null
        }
        Returns: {
          tipo: string | null
          clave: string | null
          nombre: string | null
          cliente: string | null
          facturas: number | null
          facturado_soles: number | null
          facturado_usd_sin_cambio: number | null
          facturas_sin_cambio: number | null
          parte_del_costo: number | null
          costo_del_codigo: number | null
          costo_cerrado: boolean | null
          sin_precio_de_venta: boolean | null
          costo_incompleto: number | null
          soles: number | null
          ganancia: number | null
          lineas: number | null
          lineas_sin_cambio: number | null
          pendientes: number | null
        }[]
      }
      resumen_costeo_ot: {
        Args: {
          p_orden: string | null
        }
        Returns: {
          fuente: string | null
          moneda: string | null
          monto: number | null
          pendientes: number | null
        }[]
      }
      resumen_para_aviso: {
        Args: {
          p_texto: string | null
          p_largo?: number | null
        }
        Returns: string
      }
      resumen_planilla_por_ot: {
        Args: Record<PropertyKey, never>
        Returns: {
          orden_id: string | null
          numero_ot: string | null
          tipo: string | null
          periodo: string | null
          moneda: string | null
          monto: number | null
        }[]
      }
      retirar_documento_unidad: {
        Args: {
          p_documento: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      revisar_activos: {
        Args: {
          p_hoy?: string | null
        }
        Returns: {
          tipo: string | null
          polizas: number | null
          cuentas: number | null
        }[]
      }
      revisar_entregas_al_cliente: {
        Args: {
          p_hoy: string | null
        }
        Returns: {
          tipo: string | null
          avisos: number | null
          cuentas: number | null
        }[]
      }
      revisar_ficha_de_la_ot: {
        Args: {
          p_ficha: Json | null
          p_accesorios: Json | null
        }
        Returns: null
      }
      revisar_objetivo_de_area: {
        Args: {
          p_tipo: string | null
          p_descripcion: string | null
          p_indicador: string | null
          p_meta: number | null
          p_unidad: string | null
          p_sentido: string | null
          p_peso: number | null
        }
        Returns: null
      }
      revisar_stock_requerimiento: {
        Args: {
          p_detalle: string | null
          p_decision: string | null
        }
        Returns: string
      }
      revisar_tiempos_de_entrega: {
        Args: {
          p_hoy?: string | null
        }
        Returns: {
          tipo: string | null
          avisos: number | null
          cuentas: number | null
        }[]
      }
      revisar_tramites: {
        Args: {
          p_hoy?: string | null
        }
        Returns: {
          tipo: string | null
          avisos: number | null
          cuentas: number | null
        }[]
      }
      revisar_tributos: {
        Args: {
          p_hoy?: string | null
        }
        Returns: {
          tipo: string | null
          ordenes: number | null
          cuentas: number | null
        }[]
      }
      revisar_version_plano: {
        Args: {
          p_id: string | null
          p_aprobar: boolean | null
          p_observacion?: string | null
        }
        Returns: string
      }
      revisiones_de_salida_pendientes: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          registro_id: string | null
          placa: string | null
          chasis: string | null
          codigo_interno: string | null
          unidad: string | null
          empresa: string | null
          ingreso_en: string | null
          concepto: string | null
          solicitante: string | null
          creado_en: string | null
          escaneo_ruta: string | null
        }[]
      }
      rq_almacen_todavia_no_lo_recibe: {
        Args: {
          p_rq: string | null
        }
        Returns: boolean
      }
      rq_avisar_los_que_quedan_libres: {
        Args: {
          p_codigo: string | null
        }
        Returns: null
      }
      rq_entregar_con_faltante: {
        Args: {
          p_id: string | null
          p_nota: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      rq_exigir: {
        Args: {
          p_tipo: string | null
          p_paso: string | null
        }
        Returns: null
      }
      rq_exigir_del_area: {
        Args: {
          p_tipo: string | null
          p_paso: string | null
          p_area_id: string | null
          p_creado_por: string | null
        }
        Returns: null
      }
      rq_llego_a_almacen: {
        Args: {
          p_rq: string | null
        }
        Returns: string
      }
      rq_marcar_en_atencion: {
        Args: {
          p_id: string | null
          p_nota: string | null
        }
        Returns: string
      }
      rq_marcar_entregado: {
        Args: {
          p_id: string | null
          p_nota: string | null
        }
        Returns: string
      }
      rq_marcar_listo_en_almacen: {
        Args: {
          p_id: string | null
          p_nota: string | null
        }
        Returns: string
      }
      rq_marcar_sin_stock: {
        Args: {
          p_id: string | null
          p_nota: string | null
        }
        Returns: string
      }
      rq_pide_lo_prestado: {
        Args: {
          p_rq: string | null
          p_material: string | null
          p_cantidad: number | null
        }
        Returns: boolean
      }
      rq_que_leo: {
        Args: {
          p_ids: string[] | null
        }
        Returns: string[]
      }
      rq_revisar_stock: {
        Args: {
          p_id: string | null
          p_lineas: Json | null
          p_nota: string | null
        }
        Returns: string
      }
      rrhh_anular_decision_horas_extras: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      rrhh_anular_observacion: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      rrhh_anular_pago_oficina: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      rrhh_anular_permiso: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      rrhh_anular_rxh_personal: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      rrhh_anular_tareo: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      rrhh_anular_uso_saldo: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      rrhh_cambiar_estado_trabajador: {
        Args: {
          p_id: string | null
          p_activo: boolean | null
        }
        Returns: string
      }
      rrhh_codigos_internos: {
        Args: Record<PropertyKey, never>
        Returns: {
          codigo: string | null
        }[]
      }
      rrhh_corregir_objetivo_area: {
        Args: {
          p_id: string | null
          p_descripcion: string | null
          p_indicador: string | null
          p_meta: number | null
          p_unidad: string | null
          p_sentido: string | null
          p_peso: number | null
        }
        Returns: string
      }
      rrhh_dar_de_alta_trabajador: {
        Args: {
          p_trabajador_id: string | null
          p_fecha: string | null
        }
        Returns: string
      }
      rrhh_dar_de_baja_trabajador: {
        Args: {
          p_trabajador_id: string | null
          p_fecha: string | null
        }
        Returns: string
      }
      rrhh_decidir_horas_extras: {
        Args: {
          p_id: string | null
          p_trabajador_id: string | null
          p_fecha: string | null
          p_decision: string | null
        }
        Returns: string
      }
      rrhh_descontar_permiso: {
        Args: {
          p_id: string | null
          p_permiso_id: string | null
        }
        Returns: string
      }
      rrhh_descuentos_de_tardanzas: {
        Args: {
          p_mes: string | null
        }
        Returns: {
          trabajador_id: string | null
          descontado: number | null
          por_descontar: number | null
          documentos: string | null
        }[]
      }
      rrhh_descuentos_desde: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      rrhh_descuentos_por_aplicar: {
        Args: {
          p_hasta?: string | null
        }
        Returns: {
          trabajador_id: string | null
          nombre: string | null
          planilla: string | null
          activo: boolean | null
          concepto: string | null
          fecha: string | null
          horas: number | null
          monto: number | null
          detalle: string | null
        }[]
      }
      rrhh_dias_de_taller_de_la_oficina: {
        Args: Record<PropertyKey, never>
        Returns: {
          trabajador_id: string | null
          desde: string | null
          hasta: string | null
          por_enviar: boolean | null
          con_recibo: boolean | null
          sin_horas: string[] | null
        }[]
      }
      rrhh_dni_de_trabajadores: {
        Args: Record<PropertyKey, never>
        Returns: {
          trabajador_id: string | null
          dni: string | null
        }[]
      }
      rrhh_guardar_costo_trabajador: {
        Args: {
          p_trabajador_id: string | null
          p_costo_mensual: number | null
        }
        Returns: string
      }
      rrhh_guardar_ingreso_trabajador: {
        Args: {
          p_trabajador_id: string | null
          p_fecha: string | null
        }
        Returns: string
      }
      rrhh_guardar_planilla_trabajador: {
        Args: {
          p_trabajador_id: string | null
          p_planilla: string | null
        }
        Returns: string
      }
      rrhh_guardar_regla_horas_extras: {
        Args: {
          p_horas_tramo1: number | null
          p_recargo_tramo1: number | null
          p_recargo_tramo2: number | null
        }
        Returns: null
      }
      rrhh_guardar_regla_tardanza: {
        Args: {
          p_tolerancia_minutos: number | null
          p_tardanzas_por_descuento: number | null
          p_porcentaje_descuento: number | null
        }
        Returns: null
      }
      rrhh_guardar_remuneracion_trabajador: {
        Args: {
          p_trabajador_id: string | null
          p_remuneracion_mensual: number | null
        }
        Returns: string
      }
      rrhh_guardar_rxh_trabajador: {
        Args: {
          p_trabajador_id: string | null
          p_ruc: string | null
          p_monto_fijo: number | null
          p_frecuencia: string | null
          p_suspension_cuarta: boolean | null
          p_activo: boolean | null
        }
        Returns: string
      }
      rrhh_guardar_trabajador: {
        Args: {
          p_id: string | null
          p_nombres: string | null
          p_apellidos: string | null
          p_dni: string | null
          p_cargo: string | null
          p_area_id: string | null
          p_hora_entrada: string | null
          p_hora_salida: string | null
          p_banco: string | null
          p_tipo_cuenta: string | null
          p_numero_cuenta: string | null
          p_cci: string | null
        }
        Returns: string
      }
      rrhh_horas_del_dia: {
        Args: {
          p_trabajador_id: string | null
          p_fecha: string | null
        }
        Returns: number
      }
      rrhh_horas_esperando_costo: {
        Args: Record<PropertyKey, never>
        Returns: {
          trabajador_id: string | null
          nombre: string | null
          horas: number | null
          lineas: number | null
          desde: string | null
        }[]
      }
      rrhh_inicio_registro_pagos_oficina: {
        Args: Record<PropertyKey, never>
        Returns: {
          trabajador_id: string | null
          desde: string | null
        }[]
      }
      rrhh_justificar_permiso: {
        Args: {
          p_id: string | null
          p_permiso_id: string | null
          p_horas?: number | null
        }
        Returns: string
      }
      rrhh_justificar_tardanza: {
        Args: {
          p_marca: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      rrhh_no_amplia_el_plazo: {
        Args: {
          p_etapa: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      rrhh_permisos_con_estado: {
        Args: {
          p_mes?: string | null
        }
        Returns: {
          id: string | null
          trabajador_id: string | null
          nombre: string | null
          cargo: string | null
          activo: boolean | null
          planilla: string | null
          fecha: string | null
          horas: number | null
          motivo: string | null
          justificadas: number | null
          descontadas: number | null
          por_justificar: number | null
          saldo: number | null
          reportado: boolean | null
          ingreso: string | null
          salida: string | null
          horas_reporte: number | null
          horas_pagadas: number | null
          descontado: number | null
          valor_hora: number | null
          por_restar: number | null
          del_taller: boolean | null
          creado_en: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
        }[]
      }
      rrhh_permisos_personal: {
        Args: {
          p_mes?: string | null
        }
        Returns: {
          id: string | null
          trabajador_id: string | null
          nombre: string | null
          cargo: string | null
          activo: boolean | null
          fecha: string | null
          horas: number | null
          motivo: string | null
          justificadas: number | null
          por_justificar: number | null
          saldo: number | null
          creado_en: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
        }[]
      }
      rrhh_planilla_al_costo: {
        Args: {
          p_planilla: string | null
        }
        Returns: {
          persona_id: string | null
          trabajador_id: string | null
          trabajador: string | null
          como: string | null
          costo: number | null
          horas: number | null
          costo_horas: number | null
          recargo: number | null
          ajuste: number | null
          entra: number | null
          codigos: number | null
          mes_con_horas: boolean | null
        }[]
      }
      rrhh_recargo_extras_del_mes: {
        Args: {
          p_mes: string | null
        }
        Returns: {
          codigo: string | null
          fecha: string | null
          documento: string | null
          planilla_id: string | null
          personas: number | null
          horas: number | null
          monto: number | null
        }[]
      }
      rrhh_registrar_objetivo_area: {
        Args: {
          p_id: string | null
          p_area: string | null
          p_tipo: string | null
          p_descripcion: string | null
          p_indicador: string | null
          p_meta: number | null
          p_unidad: string | null
          p_sentido: string | null
          p_peso: number | null
          p_desde: string | null
        }
        Returns: string
      }
      rrhh_registrar_observacion: {
        Args: {
          p_id: string | null
          p_trabajador_id: string | null
          p_fecha: string | null
          p_tipo: string | null
          p_motivo: string | null
          p_detalle: string | null
          p_codigo_interno?: string | null
          p_dias_suspension?: number | null
        }
        Returns: string
      }
      rrhh_registrar_pago_oficina: {
        Args: {
          p_id: string | null
          p_trabajador_id: string | null
          p_desde: string | null
          p_hasta: string | null
          p_monto: number | null
          p_aportes: number | null
          p_nota: string | null
          p_ya_depositado: boolean | null
        }
        Returns: string
      }
      rrhh_registrar_permiso: {
        Args: {
          p_id: string | null
          p_trabajador_id: string | null
          p_fecha: string | null
          p_horas: number | null
          p_motivo: string | null
        }
        Returns: string
      }
      rrhh_registrar_rxh_personal: {
        Args: {
          p_id: string | null
          p_trabajador_id: string | null
          p_numero: string | null
          p_fecha_emision: string | null
          p_periodo_desde: string | null
          p_periodo_hasta: string | null
          p_monto_bruto: number | null
          p_retencion: boolean | null
          p_concepto: string | null
          p_ruta: string | null
          p_suma: string[] | null
        }
        Returns: string
      }
      rrhh_registrar_tareo: {
        Args: {
          p_id: string | null
          p_trabajador_id: string | null
          p_fecha: string | null
          p_codigo_interno: string | null
          p_horas: number | null
          p_labor?: string | null
        }
        Returns: string
      }
      rrhh_reportar_permiso: {
        Args: {
          p_id: string | null
          p_permiso_id: string | null
          p_tipo: string | null
          p_nota?: string | null
        }
        Returns: string
      }
      rrhh_responder_rxh_personal: {
        Args: {
          p_id: string | null
          p_respuesta: string | null
        }
        Returns: string
      }
      rrhh_retirar_objetivo_area: {
        Args: {
          p_id: string | null
          p_desde: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      rrhh_tardanzas_del_mes: {
        Args: {
          p_mes: string | null
        }
        Returns: {
          trabajador_id: string | null
          nombres: string | null
          apellidos: string | null
          dni: string | null
          cargo: string | null
          activo: boolean | null
          dias_con_ingreso: number | null
          tardanzas: number | null
          minutos: number | null
          grupos: number | null
          porcentaje: number | null
          remuneracion_mensual: number | null
          descuento: number | null
        }[]
      }
      rrhh_usar_saldo_horas: {
        Args: {
          p_id: string | null
          p_trabajador_id: string | null
          p_fecha: string | null
          p_horas: number | null
          p_motivo: string | null
        }
        Returns: string
      }
      ruc_de_la_compra: {
        Args: {
          p_compra: string | null
        }
        Returns: string
      }
      ruc_es_valido: {
        Args: {
          p_ruc: string | null
        }
        Returns: boolean
      }
      rxh_nombre_de: {
        Args: {
          p_trabajador: string | null
        }
        Returns: string
      }
      rxh_personal_archivo: {
        Args: {
          p_trabajador: string | null
          p_ruta: string | null
        }
        Returns: string
      }
      rxh_personal_archivo_vinculado: {
        Args: {
          p_nombre: string | null
        }
        Returns: boolean
      }
      rxh_personal_archivo_visible: {
        Args: {
          p_nombre: string | null
        }
        Returns: boolean
      }
      rxh_personal_cuentas_por_pagar: {
        Args: Record<PropertyKey, never>
        Returns: {
          rxh_id: string | null
          banco: string | null
          tipo_cuenta: string | null
          numero_cuenta: string | null
          cci: string | null
        }[]
      }
      rxh_personal_por_sumar: {
        Args: Record<PropertyKey, never>
        Returns: {
          trabajador_id: string | null
          concepto: string | null
          fecha: string | null
          horas: number | null
          monto: number | null
          detalle: string | null
          clave: string | null
        }[]
      }
      rxh_personal_puede_subir: {
        Args: {
          p_nombre: string | null
        }
        Returns: boolean
      }
      rxh_personal_quienes_emiten: {
        Args: Record<PropertyKey, never>
        Returns: {
          trabajador_id: string | null
          nombres: string | null
          apellidos: string | null
          cargo: string | null
        }[]
      }
      rxh_quien_lo_lleva: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      saldo_de_la_nota_credito: {
        Args: {
          p_nota: string | null
        }
        Returns: number
      }
      saldo_horas_de: {
        Args: {
          p_trabajador_id: string | null
        }
        Returns: number
      }
      saldo_horas_por_persona: {
        Args: {
          p_trabajador_id?: string | null
        }
        Returns: {
          trabajador_id: string | null
          nombre: string | null
          cargo: string | null
          reservadas: number | null
          usadas: number | null
          saldo: number | null
        }[]
      }
      saldo_material_interno: {
        Args: {
          p_material: string | null
        }
        Returns: number
      }
      saldo_registrado_material: {
        Args: {
          p_material: string | null
        }
        Returns: number
      }
      saldos_de_servicios: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          orden_servicio_id: string | null
          moneda: string | null
          total: number | null
          detraccion: number | null
          detraccion_en_moneda: number | null
          al_proveedor: number | null
          pagado_proveedor: number | null
          pagado_detraccion: number | null
          saldo_proveedor: number | null
          saldo_detraccion: number | null
          cancelada: boolean | null
        }[]
      }
      salida_de_material_interna: {
        Args: {
          p_id: string | null
          p_material: string | null
          p_cantidad: number | null
          p_unidad: string | null
          p_codigo: string | null
          p_motivo: string | null
          p_recibe: string | null
          p_foto: string | null
          p_requerimiento_linea: string | null
          p_prestado: number | null
        }
        Returns: string
      }
      salidas_a_recojo: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          en_recojo_en: string | null
        }[]
      }
      salidas_de_la_cotizacion: {
        Args: {
          p_cotizacion: string | null
          p_sin: string | null
        }
        Returns: {
          orden_id: string | null
          salio_en: string | null
        }[]
      }
      salidas_de_requerimientos: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          movimiento_id: string | null
          requerimiento_id: string | null
          requerimiento_linea_id: string | null
          item: number | null
          cantidad: number | null
          unidad: string | null
          material: string | null
          numero_salida: string | null
          salio_en: string | null
          recibido_por: string | null
          con_foto: boolean | null
          puede_anotar: boolean | null
          nota_abierta: string | null
        }[]
      }
      salidas_por_revisar_de_ot_anulada: {
        Args: Record<PropertyKey, never>
        Returns: {
          revision_id: string | null
          ot_numero: string | null
          cotizacion_id: string | null
          numero_de_unidad: number | null
        }[]
      }
      seguimiento_de_insumos: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          requerimiento_id: string | null
          item: number | null
          visto_diseno: string | null
          fecha_esperada: string | null
          recibido_por: string | null
          recibido_en: string | null
        }[]
      }
      semaforo_de_fecha: {
        Args: {
          p_fecha: string | null
          p_terminada?: boolean | null
        }
        Returns: string
      }
      sembrar_feriados: {
        Args: {
          p_anio: number | null
        }
        Returns: number
      }
      sembrar_plantilla_ficha: {
        Args: {
          p_tipo_codigo: string | null
          p_nombre: string | null
          p_descripcion: string | null
          p_lineas: Json | null
          p_accesorios: Json | null
          p_tipo_unidad?: string | null
          p_capacidad?: string | null
          p_fuentes?: string[] | null
          p_predeterminada?: boolean | null
        }
        Returns: string
      }
      sembrar_verificacion: {
        Args: {
          p_codigo: string | null
          p_pasos: string[] | null
        }
        Returns: number
      }
      separado_de_cada_linea: {
        Args: {
          p_materiales: string[] | null
        }
        Returns: {
          linea: string | null
          material_id: string | null
          codigo: string | null
          numero: string | null
          cantidad: number | null
        }[]
      }
      separar_lo_que_se_compra_despues: {
        Args: {
          p_detalle: string | null
          p_orden?: string[] | null
        }
        Returns: number
      }
      servicio_con_el_cambio_fijo: {
        Args: {
          p_orden_servicio: string | null
        }
        Returns: boolean
      }
      servicio_con_voucher_de_detraccion: {
        Args: {
          p_orden_servicio: string | null
        }
        Returns: boolean
      }
      servicio_pagado: {
        Args: {
          p_orden_servicio: string | null
        }
        Returns: boolean
      }
      servicios_pendientes_de_pago: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      servicios_por_pagar: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          numero: string | null
          proveedor_id: string | null
          proveedor: string | null
          proveedor_documento: string | null
          codigo_interno: string | null
          descripcion: string | null
          moneda: string | null
          monto: number | null
          condicion_pago: string | null
          dias_credito: number | null
          estado: string | null
          aprobado_en: string | null
          conformidad_en: string | null
          pagado: number | null
          cancelada: boolean | null
          ultimo_pago: string | null
        }[]
      }
      siguiente_codigo_de_oficina: {
        Args: {
          p_tipo: string | null
          p_categoria: string | null
        }
        Returns: string
      }
      siguiente_correlativo: {
        Args: {
          p_tipo: Database["public"]["Enums"]["tipo_correlativo"] | null
          p_serie?: string | null
          p_sede?: string | null
        }
        Returns: string
      }
      situacion_de_cotizaciones: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          cotizacion: string | null
          en_produccion: number | null
          entregadas: number | null
          estado_cobro: string | null
          facturas: number | null
          moneda: string | null
          facturado: number | null
          cobrado: number | null
          por_cobrar: number | null
        }[]
      }
      situacion_de_facturas_anexadas: {
        Args: {
          p_documentos: string[] | null
        }
        Returns: {
          documento: string | null
          registrada: boolean | null
          mismo_numero: string | null
          factura_de_la_oc: string | null
          pagada_directo: boolean | null
        }[]
      }
      situacion_de_pago_de_compra: {
        Args: {
          p_compra: string | null
        }
        Returns: {
          en_camino: string | null
          en_camino_origen: string | null
          en_camino_alcanza: boolean | null
          pagos_vigentes: number | null
          cancelada: boolean | null
          saldo: number | null
          moneda: string | null
          factura: string | null
          factura_saldo: number | null
          aplicado: number | null
          de_mas: number | null
          otra_moneda: boolean | null
          neto: number | null
          devuelto: number | null
          devoluciones_vigentes: number | null
          sin_tomar: number | null
          otra_factura: string | null
          otra_saldo: number | null
          a_mano: number | null
          a_otras: number | null
          entera: boolean | null
        }[]
      }
      soles_de_la_linea_del_costeo: {
        Args: {
          p_fuente: string | null
          p_referencia: string | null
          p_fecha: string | null
          p_monto: number | null
        }
        Returns: number
      }
      solicitar_revision_salida: {
        Args: {
          p_id: string | null
          p_registro: string | null
          p_concepto: string | null
        }
        Returns: string
      }
      solo_leo_los_rq_de_mi_area: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      soltar_aparato_de_avisos: {
        Args: {
          p_endpoint: string | null
          p_auth: string | null
        }
        Returns: boolean
      }
      soltar_pago_de_la_boleta: {
        Args: {
          p_compra: string | null
          p_factura: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      ssoma_a_quien_se_aviso: {
        Args: {
          p_reporte: string | null
        }
        Returns: string
      }
      ssoma_accidentes: {
        Args: Record<PropertyKey, never>
        Returns: {
          reporte_id: string | null
          area_id: string | null
          fecha: string | null
          ocurrido_en: string | null
        }[]
      }
      ssoma_accion_de_hallazgo: {
        Args: {
          p_id: string | null
          p_respuesta: string | null
          p_descripcion: string | null
          p_responsable: string | null
          p_fecha_limite: string | null
        }
        Returns: string
      }
      ssoma_acciones_a_la_vista: {
        Args: {
          p_reporte: string | null
          p_inspeccion: string | null
          p_id: string | null
        }
        Returns: {
          id: string | null
          reporte_id: string | null
          reporte_numero: string | null
          reporte_tipo: string | null
          respuesta_id: string | null
          inspeccion_id: string | null
          inspeccion_fecha: string | null
          hallazgo: string | null
          area: string | null
          descripcion: string | null
          responsable_id: string | null
          responsable: string | null
          responsable_puesto: string | null
          fecha_limite: string | null
          estado: string | null
          dias_para_vencer: number | null
          creado_en: string | null
          asigno: string | null
          cerrado_en: string | null
          cerro: string | null
          nota_cierre: string | null
          fotos: number | null
          anulado_en: string | null
          motivo_anulacion: string | null
          alcance: string | null
          orden: number | null
        }[]
      }
      ssoma_acciones_visibles: {
        Args: {
          p_reporte: string | null
          p_id: string | null
        }
        Returns: {
          id: string | null
          reporte_id: string | null
          reporte_numero: string | null
          reporte_tipo: string | null
          area: string | null
          descripcion: string | null
          responsable_id: string | null
          responsable: string | null
          responsable_puesto: string | null
          fecha_limite: string | null
          estado: string | null
          dias_para_vencer: number | null
          creado_en: string | null
          asigno: string | null
          cerrado_en: string | null
          cerro: string | null
          nota_cierre: string | null
          fotos: number | null
          anulado_en: string | null
          motivo_anulacion: string | null
          alcance: string | null
          orden: number | null
        }[]
      }
      ssoma_activar_punto: {
        Args: {
          p_id: string | null
          p_activo: boolean | null
        }
        Returns: string
      }
      ssoma_agregar_punto: {
        Args: {
          p_id: string | null
          p_area: string | null
          p_texto: string | null
        }
        Returns: string
      }
      ssoma_anotar_evidencia: {
        Args: {
          p_accion: string | null
          p_evento: string | null
          p_fotos: Json | null
        }
        Returns: null
      }
      ssoma_anotar_fotos: {
        Args: {
          p_reporte: string | null
          p_fotos: Json | null
        }
        Returns: null
      }
      ssoma_anular_accion: {
        Args: {
          p_accion: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      ssoma_anular_charla: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      ssoma_anular_entrega_epp: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      ssoma_anular_inspeccion: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      ssoma_anular_reporte: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      ssoma_asistentes_de_charla: {
        Args: {
          p_charla: string | null
        }
        Returns: {
          id: string | null
          nombre: string | null
          cargo: string | null
          area: string | null
        }[]
      }
      ssoma_avisar_a: {
        Args: {
          p_usuario: string | null
          p_titulo: string | null
          p_cuerpo: string | null
          p_ruta: string | null
          p_tabla: string | null
          p_id: string | null
        }
        Returns: null
      }
      ssoma_cantidad_en_texto: {
        Args: {
          p_cantidad: number | null
        }
        Returns: string
      }
      ssoma_cerrar_accion: {
        Args: {
          p_accion: string | null
          p_evento: string | null
          p_nota: string | null
          p_fotos: Json | null
        }
        Returns: string
      }
      ssoma_charla: {
        Args: {
          p_id: string | null
        }
        Returns: {
          id: string | null
          tipo: string | null
          tema: string | null
          expositor: string | null
          fecha: string | null
          registro: string | null
          creado_en: string | null
          anulado_en: string | null
          anulo: string | null
          motivo_anulacion: string | null
        }[]
      }
      ssoma_charlas_del_mes: {
        Args: {
          p_mes: string | null
        }
        Returns: {
          id: string | null
          tipo: string | null
          tema: string | null
          expositor: string | null
          fecha: string | null
          asistentes: number | null
          fotos: number | null
          registro: string | null
          anulado_en: string | null
          anulo: string | null
          motivo_anulacion: string | null
        }[]
      }
      ssoma_clasificar: {
        Args: {
          p_reporte: string | null
          p_clasificacion: string | null
          p_hubo_atencion: boolean | null
          p_dias_perdidos: number | null
          p_causa: string | null
        }
        Returns: string
      }
      ssoma_crear_accion: {
        Args: {
          p_id: string | null
          p_reporte: string | null
          p_descripcion: string | null
          p_responsable: string | null
          p_fecha_limite: string | null
        }
        Returns: string
      }
      ssoma_cuentas_para_asignar: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          nombre: string | null
          puesto: string | null
          area: string | null
        }[]
      }
      ssoma_dia: {
        Args: {
          p_dia: string | null
        }
        Returns: string
      }
      ssoma_epp_dias_de_aviso: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      ssoma_epp_entregas_a_la_vista: {
        Args: {
          p_trabajador: string | null
          p_movimiento: string | null
          p_por_renovar: boolean | null
        }
        Returns: {
          id: string | null
          trabajador_id: string | null
          persona: string | null
          cargo: string | null
          area: string | null
          en_planta: boolean | null
          movimiento_id: string | null
          numero_salida: string | null
          material_id: string | null
          material: string | null
          unidad: string | null
          cantidad: number | null
          entregado_el: string | null
          renovar_el: string | null
          estado: string | null
          situacion: string | null
          dias: number | null
          registro: string | null
          creado_en: string | null
          sin_renovacion_en: string | null
          saco_de_renovar: string | null
          motivo_sin_renovacion: string | null
          anulado_en: string | null
          anulo: string | null
          motivo_anulacion: string | null
        }[]
      }
      ssoma_epp_estado: {
        Args: {
          p_id: string | null
          p_trabajador: string | null
          p_material: string | null
          p_entregado: string | null
          p_creado: string | null
          p_anulado: string | null
          p_sin_renovacion: string | null
        }
        Returns: string
      }
      ssoma_epp_no_se_renueva: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      ssoma_epp_por_atender: {
        Args: Record<PropertyKey, never>
        Returns: {
          por_asignar: number | null
          vencidos: number | null
          por_renovar: number | null
        }[]
      }
      ssoma_epp_por_persona: {
        Args: {
          p_trabajador: string | null
        }
        Returns: {
          id: string | null
          persona: string | null
          cargo: string | null
          area: string | null
          en_planta: boolean | null
          vigentes: number | null
          vencidas: number | null
          por_vencer: number | null
          proxima: string | null
        }[]
      }
      ssoma_epp_salida_se_reparte: {
        Args: {
          p_movimiento: string | null
        }
        Returns: string
      }
      ssoma_epp_salida_sin_reparto: {
        Args: {
          p_movimiento: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      ssoma_estuvo_en_la_planta: {
        Args: {
          p_trabajador: string | null
          p_activo: boolean | null
          p_ingreso: string | null
          p_baja: string | null
          p_desde: string | null
          p_hasta: string | null
        }
        Returns: boolean
      }
      ssoma_foto_anotada: {
        Args: {
          p_ruta: string | null
        }
        Returns: boolean
      }
      ssoma_hay_quien_reciba_el_cierre: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      ssoma_historia_de_accion: {
        Args: {
          p_accion: string | null
        }
        Returns: {
          id: string | null
          tipo: string | null
          responsable: string | null
          fecha_limite: string | null
          nota: string | null
          hizo: string | null
          hizo_puesto: string | null
          creado_en: string | null
          fotos: number | null
        }[]
      }
      ssoma_hoy: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      ssoma_inspecciones_a_la_vista: {
        Args: {
          p_id: string | null
        }
        Returns: {
          id: string | null
          area_id: string | null
          area: string | null
          fecha: string | null
          tipo: string | null
          observacion: string | null
          registro: string | null
          creado_en: string | null
          anulado_en: string | null
          anulo: string | null
          motivo_anulacion: string | null
          puntos: number | null
          conformes: number | null
          no_conformes: number | null
          no_aplica: number | null
          sin_accion: number | null
          abiertas: number | null
          vencidas: number | null
          cerradas: number | null
          alcance: string | null
        }[]
      }
      ssoma_inspecciones_por_area: {
        Args: Record<PropertyKey, never>
        Returns: {
          area_id: string | null
          area: string | null
          puntos: number | null
          ultima_id: string | null
          ultima: string | null
          dias: number | null
          abiertas: number | null
          vencidas: number | null
        }[]
      }
      ssoma_no_asistieron: {
        Args: {
          p_mes: string | null
        }
        Returns: {
          id: string | null
          nombre: string | null
          cargo: string | null
          area: string | null
          ultima: string | null
        }[]
      }
      ssoma_nombre_de: {
        Args: {
          p_usuario: string | null
        }
        Returns: string
      }
      ssoma_origen_de_accion: {
        Args: {
          p_accion: string | null
        }
        Returns: {
          reporte: string | null
          inspeccion: string | null
          etiqueta: string | null
          ruta: string | null
        }[]
      }
      ssoma_personal_del_mes: {
        Args: {
          p_mes: string | null
        }
        Returns: number
      }
      ssoma_personal_para_charla: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          nombre: string | null
          cargo: string | null
          area: string | null
          en_planta: boolean | null
        }[]
      }
      ssoma_personal_para_elegir: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          nombre: string | null
          cargo: string | null
          area: string | null
        }[]
      }
      ssoma_personal_para_epp: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          nombre: string | null
          cargo: string | null
          area: string | null
          en_planta: boolean | null
        }[]
      }
      ssoma_por_atender: {
        Args: Record<PropertyKey, never>
        Returns: {
          por_clasificar: number | null
          sin_accion: number | null
        }[]
      }
      ssoma_punto_repetido: {
        Args: {
          p_area: string | null
          p_texto: string | null
          p_salvo: string | null
        }
        Returns: string
      }
      ssoma_reabrir_accion: {
        Args: {
          p_accion: string | null
          p_motivo: string | null
          p_fecha_limite: string | null
        }
        Returns: string
      }
      ssoma_reasignar_accion: {
        Args: {
          p_accion: string | null
          p_responsable: string | null
          p_fecha_limite: string | null
        }
        Returns: string
      }
      ssoma_recalcular_reporte: {
        Args: {
          p_reporte: string | null
        }
        Returns: boolean
      }
      ssoma_registrar_charla: {
        Args: {
          p_id: string | null
          p_tipo: string | null
          p_tema: string | null
          p_expositor: string | null
          p_fecha: string | null
          p_asistentes: string[] | null
          p_fotos: Json | null
        }
        Returns: string
      }
      ssoma_registrar_entregas_epp: {
        Args: {
          p_envio: string | null
          p_movimiento: string | null
          p_renovar_el: string | null
          p_personas: Json | null
        }
        Returns: string
      }
      ssoma_registrar_inspeccion: {
        Args: {
          p_id: string | null
          p_area: string | null
          p_fecha: string | null
          p_tipo: string | null
          p_observacion: string | null
          p_respuestas: Json | null
        }
        Returns: string
      }
      ssoma_registro_desde: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      ssoma_reportar: {
        Args: {
          p_id: string | null
          p_tipo: string | null
          p_area: string | null
          p_lugar: string | null
          p_descripcion: string | null
          p_ocurrido_en: string | null
          p_hubo_atencion: boolean | null
          p_trabajador: string | null
          p_fotos: Json | null
        }
        Returns: {
          reporte: string | null
          numero_reporte: string | null
          avisado: string | null
        }[]
      }
      ssoma_reportes_visibles: {
        Args: {
          p_id: string | null
        }
        Returns: {
          id: string | null
          numero: string | null
          tipo: string | null
          area_id: string | null
          area_codigo: string | null
          area: string | null
          lugar: string | null
          descripcion: string | null
          ocurrido_en: string | null
          hubo_atencion: boolean | null
          estado: string | null
          creado_en: string | null
          dias_en_espera: number | null
          alcance: string | null
          reporto: string | null
          reporto_puesto: string | null
          a_nombre_de: string | null
          a_nombre_de_cargo: string | null
          fotos: number | null
          anulado_en: string | null
          anulo: string | null
          motivo_anulacion: string | null
        }[]
      }
      ssoma_respuestas_de_inspeccion: {
        Args: {
          p_inspeccion: string | null
        }
        Returns: {
          id: string | null
          orden: number | null
          texto: string | null
          resultado: string | null
          hallazgo: string | null
        }[]
      }
      ssoma_salidas_de_epp: {
        Args: {
          p_movimiento: string | null
        }
        Returns: {
          movimiento_id: string | null
          numero: string | null
          fecha: string | null
          material_id: string | null
          material: string | null
          unidad: string | null
          cantidad: number | null
          devuelto: number | null
          asignado: number | null
          por_asignar: number | null
          asignado_de_mas: number | null
          recibio: string | null
          dias_sugeridos: number | null
          sin_reparto: boolean | null
          motivo_sin_reparto: string | null
          dijo_sin_reparto: string | null
          a_quien: Json | null
          no_estaban: string[] | null
        }[]
      }
      ssoma_seguimiento_de_reportes: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          reporte: string | null
          clasificacion: string | null
          hubo_atencion: boolean | null
          dias_perdidos: number | null
          causa: string | null
          clasifico: string | null
          clasificado_en: string | null
          cerrado_en: string | null
          acciones: number | null
          abiertas: number | null
          vencidas: number | null
          cerradas: number | null
        }[]
      }
      ssoma_seguridad_de_la_planta: {
        Args: Record<PropertyKey, never>
        Returns: {
          ultimo_accidente: string | null
          area_del_ultimo: string | null
          registro_desde: string | null
          dias_sin_accidentes: number | null
          reportes_abiertos: number | null
          por_clasificar: number | null
          acciones_abiertas: number | null
          acciones_vencidas: number | null
        }[]
      }
      ssoma_seguridad_por_area: {
        Args: Record<PropertyKey, never>
        Returns: {
          area_id: string | null
          area: string | null
          activa: boolean | null
          ultimo_accidente: string | null
          dias_sin_accidentes: number | null
          contado_desde: string | null
          reportes_abiertos: number | null
          por_clasificar: number | null
          acciones_abiertas: number | null
          acciones_vencidas: number | null
          vencida_mas_antigua: string | null
        }[]
      }
      ssoma_vigente_en_el_mes: {
        Args: {
          p_activo: boolean | null
          p_ingreso: string | null
          p_baja: string | null
          p_desde: string | null
          p_hasta: string | null
        }
        Returns: boolean
      }
      stock_al_aprobar_compras: {
        Args: {
          p_compras: string[] | null
        }
        Returns: {
          orden_compra_id: string | null
          material_id: string | null
          codigo: string | null
          existencia: number | null
          en_camino: number | null
          en_camino_ocs: string | null
          por_aprobar: number | null
          por_aprobar_ocs: string | null
        }[]
      }
      stock_en_almacen: {
        Args: Record<PropertyKey, never>
        Returns: {
          material_id: string | null
          codigo: string | null
          descripcion: string | null
          unidad: string | null
          almacen: string | null
          categoria: string | null
          existencia: number | null
          stock_minimo: number | null
          por_codigo: Json | null
        }[]
      }
      stock_libre_en_almacen: {
        Args: {
          p_materiales?: string[] | null
        }
        Returns: {
          material_id: string | null
          codigo: string | null
          descripcion: string | null
          unidad: string | null
          almacen: string | null
          categoria: string | null
          existencia: number | null
          stock_minimo: number | null
          reservado_ot: number | null
          separado: number | null
          libre: number | null
          por_codigo: Json | null
        }[]
      }
      subcontratistas_poner_foto: {
        Args: {
          p_id: string | null
          p_ruta: string | null
        }
        Returns: string
      }
      subcontrato_archivo: {
        Args: {
          p_subcontrato: string | null
          p_ruta: string | null
        }
        Returns: string
      }
      subcontrato_area: {
        Args: {
          p_area: string | null
        }
        Returns: string
      }
      subcontrato_costo_a_aprobar: {
        Args: {
          p_id: string | null
        }
        Returns: number
      }
      subcontrato_datos_validos: {
        Args: {
          p_codigo_interno: string | null
          p_descripcion: string | null
          p_monto: number | null
          p_fecha_inicio: string | null
          p_fecha_fin: string | null
        }
        Returns: null
      }
      subcontrato_monto_en_texto: {
        Args: {
          p_monto: number | null
          p_moneda: string | null
        }
        Returns: string
      }
      subcontrato_recibido_bruto: {
        Args: {
          p_id: string | null
        }
        Returns: number
      }
      subcontrato_ruta_adjunta: {
        Args: {
          p_ruta: string | null
        }
        Returns: boolean
      }
      subcontratos_codigos_internos: {
        Args: Record<PropertyKey, never>
        Returns: {
          codigo: string | null
        }[]
      }
      subcontratos_costo_por_aprobar: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      subcontratos_de_mano_obra_con_avance: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          avance: number | null
          ultimo_reporte: string | null
          reportes: number | null
        }[]
      }
      subcontratos_de_mi_area: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          numero: string | null
          codigo_interno: string | null
          descripcion: string | null
          estado: string | null
          area_codigo: string | null
          area_nombre: string | null
          subcontratista: string | null
          fecha_inicio: string | null
          fecha_fin: string | null
          creado_en: string | null
          terminado_en: string | null
          recibos: Json | null
        }[]
      }
      subcontratos_decidir_costo: {
        Args: {
          p_id: string | null
          p_aprobar: boolean | null
          p_monto: number | null
          p_motivo: string | null
        }
        Returns: string
      }
      subcontratos_del_area: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          numero: string | null
          codigo_interno: string | null
          descripcion: string | null
          estado: string | null
          area_codigo: string | null
          area_nombre: string | null
          subcontratista: string | null
          fecha_inicio: string | null
          fecha_fin: string | null
          terminado_en: string | null
          avance: number | null
          ultimo_reporte: string | null
          reportes: number | null
        }[]
      }
      subcontratos_del_area_con_fechas_reales: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          numero: string | null
          codigo_interno: string | null
          descripcion: string | null
          estado: string | null
          area_codigo: string | null
          area_nombre: string | null
          subcontratista: string | null
          fecha_inicio: string | null
          fecha_fin: string | null
          terminado_en: string | null
          avance: number | null
          ultimo_reporte: string | null
          reportes: number | null
          inicio_real: string | null
          fin_real: string | null
          fechas_reales_en: string | null
        }[]
      }
      subcontratos_reenviar_costo: {
        Args: {
          p_id: string | null
          p_respuesta: string | null
        }
        Returns: string
      }
      subir_boleta_planilla_diaria: {
        Args: {
          p_persona_id: string | null
          p_ruta: string | null
        }
        Returns: string
      }
      subir_revision_plano: {
        Args: {
          p_plano: string | null
          p_revision: string | null
          p_cambios: string | null
          p_nombre_archivo: string | null
        }
        Returns: string
      }
      sueldos_oficina_del_mes: {
        Args: {
          p_periodo?: string | null
        }
        Returns: {
          periodo: string | null
          personas: number | null
          monto: number | null
          sin_pago: number | null
        }[]
      }
      sufijo_societario: {
        Args: {
          p_texto: string | null
        }
        Returns: string
      }
      sumar_dias_habiles: {
        Args: {
          p_desde: string | null
          p_dias: number | null
        }
        Returns: string
      }
      sustentar_insumos: {
        Args: {
          p_requerimiento: string | null
          p_lineas: Json | null
        }
        Returns: string
      }
      termino_del_codigo_de_la_ot: {
        Args: {
          p_ot: string | null
        }
        Returns: {
          codigo: string | null
          termino: string | null
          dias_pasa_entrega: number | null
          etapas_sin_fecha: number | null
          terminado: boolean | null
        }[]
      }
      tesoreria_anular_pago_rxh_personal: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      tesoreria_anular_pago_sueldo_oficina: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      tesoreria_pagar_rxh_personal: {
        Args: {
          p_id: string | null
          p_rxh_id: string | null
          p_fecha_pago: string | null
          p_operacion: string | null
          p_ruta: string | null
          p_caja: string | null
          p_monto_cuenta: number | null
        }
        Returns: string
      }
      tesoreria_pagar_sueldo_oficina: {
        Args: {
          p_id: string | null
          p_pago_id: string | null
          p_fecha_pago: string | null
          p_monto: number | null
          p_operacion: string | null
          p_caja: string | null
          p_monto_cuenta: number | null
        }
        Returns: string
      }
      tesoreria_sueldos_de_la_oficina: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          nombre: string | null
          cargo: string | null
          desde: string | null
          hasta: string | null
          monto: number | null
          registrado_en: string | null
          pagado: boolean | null
          banco: string | null
          tipo_cuenta: string | null
          numero_cuenta: string | null
          cci: string | null
        }[]
      }
      tesoreria_sueldos_por_pagar: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      texto_de_la_hoja: {
        Args: {
          p: Json | null
          p_clave: string | null
        }
        Returns: string
      }
      texto_monto: {
        Args: {
          p_moneda: string | null
          p_monto: number | null
        }
        Returns: string
      }
      tiempos_de_entrega_actividades: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          clave: string | null
          area: string | null
          descripcion: string | null
          avance: number | null
          ultima_fecha: string | null
          reportes: number | null
        }[]
      }
      tiempos_de_entrega_cambios_de_fecha: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          etapa_id: string | null
          inicio_antes: string | null
          inicio_despues: string | null
          fin_antes: string | null
          fin_despues: string | null
          motivo: string | null
          puesto: string | null
          cambiado_en: string | null
        }[]
      }
      tiempos_de_entrega_codigos: {
        Args: {
          p_codigo?: string | null
        }
        Returns: {
          codigo: string | null
          ot_numero: string | null
          ot_estado: string | null
          cliente: string | null
          unidad: string | null
          fecha_entrega: string | null
          dias_habiles_entrega: number | null
          semaforo_entrega: string | null
          etapas: number | null
          etapas_terminadas: number | null
          etapas_vencidas: number | null
          etapas_por_vencer: number | null
          etapas_sin_fecha: number | null
          etapa_en_curso: string | null
          area_en_curso: string | null
          proxima_fecha: string | null
          semaforo: string | null
          ots_abiertas: number | null
        }[]
      }
      tiempos_de_entrega_codigos_calculado: {
        Args: {
          p_codigo?: string | null
        }
        Returns: {
          codigo: string | null
          ot_numero: string | null
          ot_estado: string | null
          cliente: string | null
          unidad: string | null
          fecha_entrega: string | null
          dias_habiles_entrega: number | null
          semaforo_entrega: string | null
          etapas: number | null
          etapas_terminadas: number | null
          etapas_vencidas: number | null
          etapas_por_vencer: number | null
          etapas_sin_fecha: number | null
          etapa_en_curso: string | null
          area_en_curso: string | null
          proxima_fecha: string | null
          semaforo: string | null
          ots_abiertas: number | null
        }[]
      }
      tiempos_de_entrega_codigos_con_termino: {
        Args: {
          p_codigo?: string | null
        }
        Returns: {
          codigo: string | null
          ot_numero: string | null
          ot_estado: string | null
          cliente: string | null
          unidad: string | null
          fecha_entrega: string | null
          dias_habiles_entrega: number | null
          semaforo_entrega: string | null
          etapas: number | null
          etapas_terminadas: number | null
          etapas_vencidas: number | null
          etapas_por_vencer: number | null
          etapas_sin_fecha: number | null
          etapa_en_curso: string | null
          area_en_curso: string | null
          proxima_fecha: string | null
          semaforo: string | null
          ots_abiertas: number | null
          termino: string | null
          dias_pasa_entrega: number | null
        }[]
      }
      tiempos_de_entrega_etapas: {
        Args: {
          p_codigo?: string | null
        }
        Returns: {
          id: string | null
          codigo: string | null
          orden: number | null
          nombre: string | null
          padre_id: string | null
          area_id: string | null
          area: string | null
          inicio_plan: string | null
          fin_plan: string | null
          inicio_real: string | null
          fin_real: string | null
          nota: string | null
          ultimo_reporte: string | null
          avance_reportado: number | null
          semaforo: string | null
          dias_habiles: number | null
        }[]
      }
      tiempos_de_entrega_etapas_calculado: {
        Args: {
          p_codigo?: string | null
        }
        Returns: {
          id: string | null
          codigo: string | null
          orden: number | null
          nombre: string | null
          padre_id: string | null
          area_id: string | null
          area: string | null
          inicio_plan: string | null
          fin_plan: string | null
          inicio_real: string | null
          fin_real: string | null
          nota: string | null
          ultimo_reporte: string | null
          avance_reportado: number | null
          semaforo: string | null
          dias_habiles: number | null
        }[]
      }
      tiempos_de_entrega_por_persona: {
        Args: Record<PropertyKey, never>
        Returns: {
          trabajador_id: string | null
          nombre: string | null
          area: string | null
          codigo: string | null
          etapa_id: string | null
          etapa: string | null
          area_etapa: string | null
          fin_plan: string | null
          inicio_real: string | null
          semaforo: string | null
          dias_habiles: number | null
        }[]
      }
      tiempos_de_entrega_por_persona_calculado: {
        Args: Record<PropertyKey, never>
        Returns: {
          trabajador_id: string | null
          nombre: string | null
          area: string | null
          codigo: string | null
          etapa_id: string | null
          etapa: string | null
          area_etapa: string | null
          fin_plan: string | null
          inicio_real: string | null
          semaforo: string | null
          dias_habiles: number | null
        }[]
      }
      tiempos_de_entrega_primera_fecha: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          etapa_id: string | null
          fin_plan_inicial: string | null
        }[]
      }
      tiene_permiso: {
        Args: {
          p_codigo: string | null
        }
        Returns: boolean
      }
      tipo_cambio_venta: {
        Args: {
          p_fecha: string | null
        }
        Returns: number
      }
      tipo_de_insumo_de_oficina: {
        Args: {
          p_tipo: string | null
        }
        Returns: string
      }
      tomar_pago_de_la_boleta: {
        Args: {
          p_id: string | null
          p_compra: string | null
          p_factura: string | null
          p_monto_boleta: number | null
          p_monto_factura: number | null
          p_ruta?: string | null
        }
        Returns: string
      }
      total_del_servicio: {
        Args: {
          p_monto: number | null
          p_lleva_igv: boolean | null
        }
        Returns: number
      }
      total_orden_compra: {
        Args: {
          p_compra: string | null
        }
        Returns: number
      }
      traba_del_cambio_de_cliente: {
        Args: {
          p_orden: string | null
        }
        Returns: string
      }
      traba_del_cambio_de_codigo: {
        Args: {
          p_orden: string | null
        }
        Returns: {
          motivo: string | null
          lleva: string[] | null
        }[]
      }
      traba_del_codigo: {
        Args: {
          p_codigo: string | null
        }
        Returns: string
      }
      trabajador_de_planilla: {
        Args: {
          p_nombre: string | null
          p_documento: string | null
        }
        Returns: string
      }
      trabajo_de_diseno_por_ot: {
        Args: Record<PropertyKey, never>
        Returns: {
          orden_id: string | null
          numero: string | null
          codigo_interno: string | null
          tipo_unidad: string | null
          estado_ot: string | null
          ultima: string | null
          actividades: Json | null
        }[]
      }
      tramite_abrir_renovacion: {
        Args: {
          p_viejo: string | null
          p_id: string | null
          p_por: string | null
        }
        Returns: string
      }
      tramite_archivo_subido: {
        Args: {
          p_tramite: string | null
          p_ruta: string | null
        }
        Returns: string
      }
      tramite_en_texto: {
        Args: {
          p_tramite: string | null
        }
        Returns: string
      }
      tramite_ruta_adjunta: {
        Args: {
          p_ruta: string | null
        }
        Returns: boolean
      }
      tramites_actualizar: {
        Args: {
          p_id: string | null
          p_estado: string | null
          p_asunto: string | null
          p_entidad: string | null
          p_expediente: string | null
          p_fecha_inicio: string | null
          p_fecha_limite: string | null
          p_nota: string | null
          p_visto: string | null
        }
        Returns: string
      }
      tramites_adjuntar_archivo: {
        Args: {
          p_id: string | null
          p_tramite: string | null
          p_clase: string | null
          p_descripcion: string | null
          p_ruta: string | null
          p_nombre: string | null
        }
        Returns: string
      }
      tramites_anotar_gestion: {
        Args: {
          p_id: string | null
          p_tramite: string | null
          p_fecha: string | null
          p_detalle: string | null
        }
        Returns: string
      }
      tramites_archivos: {
        Args: {
          p_tramite: string | null
        }
        Returns: {
          id: string | null
          clase: string | null
          descripcion: string | null
          nombre: string | null
          mime: string | null
          tamano: number | null
          subido_en: string | null
          subio: string | null
          retirado_en: string | null
          retiro: string | null
          retiro_motivo: string | null
          puede_retirar: boolean | null
        }[]
      }
      tramites_concluir: {
        Args: {
          p_id: string | null
          p_tramite: string | null
          p_ruta: string | null
          p_nombre: string | null
          p_fecha: string | null
          p_vigente_hasta: string | null
        }
        Returns: string
      }
      tramites_de_la_orden: {
        Args: {
          p_orden: string | null
        }
        Returns: {
          id: string | null
          numero: string | null
          tipo: string | null
          origen: string | null
          estado: string | null
          situacion: string | null
          fecha_limite: string | null
          fecha_conclusion: string | null
          vencido: boolean | null
          ve: boolean | null
          de_la_regla: boolean | null
        }[]
      }
      tramites_gestiones: {
        Args: {
          p_tramite: string | null
        }
        Returns: {
          id: string | null
          fecha: string | null
          detalle: string | null
          anotado_en: string | null
          anoto: string | null
        }[]
      }
      tramites_guardar_tipo: {
        Args: {
          p_id: string | null
          p_nombre: string | null
          p_entidad: string | null
          p_ambito: string | null
          p_se_renueva: boolean | null
          p_dias_aviso: Json | null
          p_activo: boolean | null
          p_alta: boolean | null
          p_dias_ot?: number | null
          p_solo_sin_placa?: boolean | null
        }
        Returns: {
          tipo: string | null
          creado: boolean | null
        }[]
      }
      tramites_pedir_anulacion: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      tramites_registrar: {
        Args: {
          p_id: string | null
          p_tipo: string | null
          p_unidad: string | null
          p_orden: string | null
          p_asunto: string | null
          p_entidad: string | null
          p_expediente: string | null
          p_fecha_inicio: string | null
          p_fecha_limite: string | null
          p_nota: string | null
        }
        Returns: {
          tramite: string | null
          numero_tramite: string | null
        }[]
      }
      tramites_renovar: {
        Args: {
          p_id: string | null
          p_nuevo: string | null
        }
        Returns: {
          tramite: string | null
          numero_tramite: string | null
        }[]
      }
      tramites_resolver_anulacion: {
        Args: {
          p_id: string | null
          p_aprobar: boolean | null
          p_motivo: string | null
          p_pedido: string | null
        }
        Returns: {
          tramite: string | null
          anulado: boolean | null
        }[]
      }
      tramites_retirar_archivo: {
        Args: {
          p_archivo: string | null
          p_motivo: string | null
        }
        Returns: boolean
      }
      tramites_unidades_para_elegir: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          placa: string | null
          codigo_interno: string | null
          carroceria: string | null
          marca: string | null
          cliente: string | null
          ordenes: Json | null
        }[]
      }
      tramites_ve_los_de_unidades: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      tramites_ve_todos: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      tramites_visibles: {
        Args: {
          p_id: string | null
        }
        Returns: {
          id: string | null
          numero: string | null
          estado: string | null
          situacion: string | null
          creado_en: string | null
          actualizado_en: string | null
          tipo_id: string | null
          tipo: string | null
          se_renueva: boolean | null
          ambito: string | null
          entidad: string | null
          asunto: string | null
          expediente: string | null
          fecha_inicio: string | null
          fecha_limite: string | null
          dias_para_limite: number | null
          vencido: boolean | null
          nota: string | null
          unidad_id: string | null
          placa: string | null
          codigo_interno: string | null
          carroceria: string | null
          cliente: string | null
          orden_id: string | null
          orden_numero: string | null
          registro: string | null
          registro_puesto: string | null
          anulacion_pedida_en: string | null
          anulacion_pidio: string | null
          motivo_anulacion: string | null
          anulacion_rechazada_en: string | null
          anulacion_rechazo: string | null
          anulacion_rechazo_motivo: string | null
          anulado_en: string | null
          anulo: string | null
          puede_actualizar: boolean | null
          puede_pedir_anulacion: boolean | null
          puede_resolver_anulacion: boolean | null
          fecha_conclusion: string | null
          vigente_hasta: string | null
          concluido_en: string | null
          concluyo: string | null
          archivos: number | null
          puede_llevar_expediente: boolean | null
          puede_concluir: boolean | null
          origen: string | null
          por_vencer: boolean | null
          renueva_a: string | null
          renueva_numero: string | null
          renovado_con: string | null
          renovado_numero: string | null
          renovado_estado: string | null
          puede_renovar: boolean | null
        }[]
      }
      transitar_informe_diseno: {
        Args: {
          p_informe: string | null
          p_estado: string | null
          p_observacion?: string | null
        }
        Returns: string
      }
      trazabilidad_de_compras: {
        Args: Record<PropertyKey, never>
        Returns: {
          tipo: string | null
          id: string | null
          numero: string | null
          referencia: string | null
          descripcion: string | null
          creado_en: string | null
          emitido_por: string | null
          origen: string | null
          requerimientos: Json | null
          ordenes: string[] | null
          codigos: string[] | null
          areas: string[] | null
          proveedor: string | null
          proveedor_id: string | null
          moneda: string | null
          total: number | null
          sin_precio: boolean | null
          condicion_pago: string | null
          dias_credito: number | null
          con_factura: boolean | null
          aprobacion: string | null
          aprobado_en: string | null
          motivo_rechazo: string | null
          estado: string | null
          recojo: string | null
          entregado_almacen_en: string | null
          ingreso: string | null
          anulado_en: string | null
          motivo_anulacion: string | null
          facturado: number | null
          facturada_entera: boolean | null
          facturas: Json | null
          pagos: Json | null
          documentos: Json | null
          peso_kg: number | null
          en_lista: boolean | null
          guia: Json | null
          guias_anuladas: number | null
          pago: string | null
        }[]
      }
      tributo_en_texto: {
        Args: {
          p_tributo: string | null
          p_detalle: string | null
          p_periodo: string | null
        }
        Returns: string
      }
      tributo_ruta: {
        Args: {
          p_orden: string | null
        }
        Returns: string
      }
      tributo_soles: {
        Args: {
          p_monto: number | null
        }
        Returns: string
      }
      tributos_anular: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      tributos_anular_pago: {
        Args: {
          p_id: string | null
          p_motivo: string | null
        }
        Returns: string
      }
      tributos_archivo: {
        Args: {
          p_orden: string | null
          p_ruta: string | null
        }
        Returns: string
      }
      tributos_archivo_vinculado: {
        Args: {
          p_nombre: string | null
        }
        Returns: boolean
      }
      tributos_decidir: {
        Args: {
          p_id: string | null
          p_aprobar: boolean | null
          p_motivo: string | null
        }
        Returns: string
      }
      tributos_emitir: {
        Args: {
          p_id: string | null
          p_tributo: string | null
          p_detalle: string | null
          p_periodo: string | null
          p_monto: number | null
          p_vence: string | null
          p_nota: string | null
          p_ruta: string | null
          p_corrige: string | null
          p_compensada: boolean | null
          p_compensada_el: string | null
          p_compensacion_numero: string | null
          p_compensacion_ruta: string | null
        }
        Returns: string
      }
      tributos_exigir: {
        Args: {
          p_permiso: string | null
        }
        Returns: string
      }
      tributos_pagar: {
        Args: {
          p_id: string | null
          p_orden_id: string | null
          p_fecha_pago: string | null
          p_operacion: string | null
          p_ruta: string | null
          p_caja: string | null
          p_monto_cuenta: number | null
        }
        Returns: string
      }
      tributos_puede_subir: {
        Args: {
          p_nombre: string | null
        }
        Returns: boolean
      }
      tributos_ve: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      ultima_ot_anulada_de_la_venta: {
        Args: {
          p_cotizacion: string | null
        }
        Returns: {
          numero: string | null
          anulada_en: string | null
          paso: boolean | null
        }[]
      }
      unidad_de_la_factura_por_su_codigo: {
        Args: {
          p_cotizacion: string | null
          p_codigo: string | null
        }
        Returns: number
      }
      unidad_que_dejo_la_ot: {
        Args: {
          p_orden: string | null
          p_cotizacion: string | null
        }
        Returns: number
      }
      unidades_del_cliente_con_su_entrega: {
        Args: {
          p_cliente: string | null
        }
        Returns: {
          unidad_id: string | null
          ot_numero: string | null
          estado: string | null
          fecha_entrega: string | null
        }[]
      }
      unidades_en_letra: {
        Args: {
          p_n: number | null
        }
        Returns: string
      }
      unidades_libres_con_factura_de_todas: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          cotizacion: string | null
          numero_de_unidad: number | null
        }[]
      }
      unidades_libres_ya_facturadas: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          cotizacion: string | null
          numero_de_unidad: number | null
          codigo_facturado: string | null
        }[]
      }
      unidades_para_salida_almacen: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          nombre: string | null
          codigo_interno: string | null
          placa: string | null
          vehiculo: string | null
          ordenes: string | null
        }[]
      }
      unidades_que_pasaron_a_otro_comprador: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          cotizacion_id: string | null
          pasaron: number | null
          unidades: number | null
        }[]
      }
      unidades_que_salieron_de_la_cotizacion: {
        Args: {
          p_cotizacion: string | null
        }
        Returns: Json
      }
      unir_repetidos_interno: {
        Args: {
          p_repetido: string | null
          p_queda: string | null
          p_total: number | null
          p_por: string | null
        }
        Returns: number
      }
      usuario_actual: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      usuario_programa_recojos: {
        Args: {
          p_usuario: string | null
        }
        Returns: boolean
      }
      usuarios_diseno_asignables: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string | null
          nombre: string | null
          rol: string | null
        }[]
      }
      vale_lo_devuelto_sin_reponer: {
        Args: {
          p_compra: string | null
        }
        Returns: number
      }
      validar_datos_de_compra: {
        Args: {
          p_con_factura: boolean | null
          p_codigo_interno: string | null
        }
        Returns: null
      }
      validar_fecha_planilla_almacen: {
        Args: {
          p_material: string | null
          p_fecha: string | null
        }
        Returns: null
      }
      validar_ingresos_compra: {
        Args: {
          p_compra: string | null
          p_lineas: Json | null
          p_documento?: string | null
        }
        Returns: number
      }
      validar_reporte_diario: {
        Args: {
          p_id: string | null
          p_lado: string | null
        }
        Returns: string
      }
      validar_requerimiento: {
        Args: {
          p_id: string | null
          p_nota: string | null
        }
        Returns: string
      }
      valorizar_material: {
        Args: {
          p_id: string | null
          p_material: string | null
          p_precio: number | null
          p_moneda: string | null
          p_observacion: string | null
          p_con_igv: boolean | null
        }
        Returns: string
      }
      ve_documentacion_de_unidades: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      ve_el_requerimiento: {
        Args: {
          p_rq: string | null
        }
        Returns: boolean
      }
      ve_imagen_de_codigos: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      ve_la_orden_de_compra: {
        Args: {
          p_compra: string | null
        }
        Returns: boolean
      }
      ve_la_orden_de_servicio: {
        Args: {
          p_os: string | null
        }
        Returns: boolean
      }
      ve_las_compras_de_las_areas: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      ve_lo_comercial_de_la_ot: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      ve_ordenes_de_servicio: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      ve_pdf_de_codigos: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      vehiculo_anotar_fotos: {
        Args: {
          p_registro: string | null
          p_momento: string | null
          p_fotos: Json | null
        }
        Returns: null
      }
      vehiculo_avance_del_codigo: {
        Args: {
          p_codigo: string | null
        }
        Returns: number
      }
      vehiculo_descripcion_de_unidad: {
        Args: {
          p_unidad: string | null
        }
        Returns: string
      }
      vehiculo_enlazar_si_calza: {
        Args: {
          p_unidad: string | null
        }
        Returns: null
      }
      vehiculo_enlazar_su_ot: {
        Args: {
          p_registro: string | null
          p_orden: string | null
        }
        Returns: string
      }
      vehiculo_espera_otra_ot: {
        Args: {
          p_registro: string | null
        }
        Returns: boolean
      }
      vehiculo_lo_que_falta_para_salir: {
        Args: {
          p_registro: string | null
          p_con_tesoreria: boolean | null
        }
        Returns: string
      }
      vehiculo_motivo_exige_codigo: {
        Args: {
          p_motivo: string | null
        }
        Returns: boolean
      }
      vehiculo_ot_de_garantia_abierta: {
        Args: {
          p_unidad: string | null
        }
        Returns: string
      }
      vehiculo_que_sale_por_su_ot: {
        Args: {
          p_orden: string | null
          p_unidad: string | null
          p_codigo: string | null
        }
        Returns: {
          ot_numero: string | null
          ot_estado: string | null
        }[]
      }
      vehiculos_codigos_para_enlazar: {
        Args: Record<PropertyKey, never>
        Returns: {
          codigo_interno: string | null
          orden_numero: string | null
          cliente: string | null
          unidad: string | null
          placa: string | null
          chasis: string | null
          en_planta: boolean | null
        }[]
      }
      vehiculos_codigos_para_ingreso: {
        Args: Record<PropertyKey, never>
        Returns: {
          codigo_interno: string | null
          unidad_id: string | null
          orden_id: string | null
          orden_numero: string | null
          cliente: string | null
          unidad: string | null
          placa: string | null
          chasis: string | null
          en_planta: boolean | null
          garantia_numero: string | null
        }[]
      }
      vehiculos_de_quien: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          registro_id: string | null
          cliente: string | null
          tipo_documento: string | null
          documento: string | null
          orden_numero: string | null
          tipo_vehiculo: string | null
        }[]
      }
      vehiculos_estado_de_salida: {
        Args: {
          p_registros: string[] | null
        }
        Returns: {
          registro_id: string | null
          exige: boolean | null
          avance: number | null
          tesoreria: string | null
          falta_para_pedir: string | null
          falta_para_salir: string | null
          garantia_ot: string | null
          garantia_estado: string | null
        }[]
      }
      vehiculos_ots_para_ingreso: {
        Args: Record<PropertyKey, never>
        Returns: {
          orden_id: string | null
          orden_numero: string | null
          tipo: string | null
          estado: string | null
          cliente: string | null
          unidad_id: string | null
          unidad: string | null
          placa: string | null
          chasis: string | null
          en_planta: boolean | null
        }[]
      }
      venta_que_paso_a_otro_comprador: {
        Args: {
          p_numero: string | null
          p_cantidad: number | null
          p_vigentes: number | null
          p_salieron: string[] | null
        }
        Returns: string
      }
      venta_reabierta: {
        Args: {
          p_cotizacion: string | null
        }
        Returns: Json
      }
      ventas_cerradas_por_otro_comprador: {
        Args: {
          p_ids: string[] | null
        }
        Returns: {
          cotizacion_id: string | null
          ordenes: string[] | null
        }[]
      }
      verificacion_del_codigo: {
        Args: {
          p_codigo: string | null
        }
        Returns: {
          orden_id: string | null
          orden_numero: string | null
          orden_estado: string | null
          orden_cerrada: boolean | null
          mi_avance: number | null
          id: string | null
          numero: number | null
          descripcion: string | null
          observaciones: string | null
          avance_1: boolean | null
          avance_1_en: string | null
          avance_1_por: string | null
          avance_1_puesto: string | null
          avance_2: boolean | null
          avance_2_en: string | null
          avance_2_por: string | null
          avance_2_puesto: string | null
        }[]
      }
      verificacion_por_marcar: {
        Args: Record<PropertyKey, never>
        Returns: {
          codigo: string | null
          pasos: number | null
          por_marcar: number | null
        }[]
      }
      versiones_de_los_pdf_de_la_ot: {
        Args: {
          p_orden: string | null
        }
        Returns: {
          adjunto: string | null
          version: number | null
        }[]
      }
    }
    Enums: {
      accion_auditoria: "INSERT" | "UPDATE" | "DELETE"
      categoria_vehicular: "O3" | "O4" | "N1" | "N2" | "N3"
      estado_cotizacion_pdf: "POR_REVISAR" | "APROBADA" | "RECHAZADA" | "ANULADA"
      estado_etapa_ot: "PENDIENTE" | "EN_PROCESO" | "PAUSADA" | "TERMINADA" | "OMITIDA" | "REQUIERE_REVISION"
      estado_flota: "EN_TALLER" | "LISTA" | "SALIO"
      estado_ot: "BORRADOR" | "APROBADA" | "PROGRAMADA" | "EN_PROCESO" | "PAUSADA" | "CONTROL_CALIDAD" | "TERMINADA" | "ENTREGADA" | "FACTURADA" | "ANULADA"
      estado_plazo: "VIGENTE" | "POR_VENCER" | "VENCIDO" | "CUMPLIDO" | "CUMPLIDO_TARDE"
      estado_revision: "PENDIENTE" | "APROBADO" | "OBSERVADO"
      magnitud_medida: "UNIDAD" | "MASA" | "LONGITUD" | "AREA" | "VOLUMEN"
      moneda: "PEN" | "USD"
      prioridad_ot: "BAJA" | "NORMAL" | "ALTA" | "URGENTE"
      tipo_correlativo: "ORDEN_TRABAJO" | "REQUERIMIENTO" | "ORDEN_COMPRA" | "INGRESO_ALMACEN" | "SALIDA_ALMACEN" | "DEVOLUCION_ALMACEN" | "AJUSTE_INVENTARIO" | "PARTE_DIARIO" | "ACTA_CONFORMIDAD" | "INSPECCION_CALIDAD" | "TRANSFERENCIA_ALMACEN" | "RECEPCION_COMPRA" | "ORDEN_SERVICIO" | "PLANILLA_DIARIA" | "SUBCONTRATO" | "REPORTE_INCIDENTE" | "REPORTE_AVERIA" | "RECLAMO_GARANTIA" | "TRAMITE" | "ORDEN_TRIBUTO"
      tipo_documento_cliente: "RUC" | "DNI" | "CE" | "PASAPORTE"
      tipo_evento_ot: "CREACION" | "CAMBIO_ESTADO" | "AVANCE" | "MATERIAL" | "DOCUMENTO" | "INSPECCION" | "PAUSA" | "REANUDACION" | "COMENTARIO" | "ENTREGA"
      tipo_trabajo_ot: "FABRICACION" | "REPARACION" | "REPOTENCIACION" | "MANTENIMIENTO" | "GARANTIA"
      tipo_unidad_carroceria: "SEMIRREMOLQUE" | "CARROCERIA_MONTADA"
      tipo_vehiculo: "VOLQUETE" | "TRACTO" | "SEMIRREMOLQUE" | "CAMION" | "REMOLQUE" | "FURGON" | "OTRO"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type SchemaPublico = Database['public']

export type Tablas<T extends keyof SchemaPublico['Tables']> = SchemaPublico['Tables'][T]['Row']
export type TablasInsert<T extends keyof SchemaPublico['Tables']> = SchemaPublico['Tables'][T]['Insert']
export type TablasUpdate<T extends keyof SchemaPublico['Tables']> = SchemaPublico['Tables'][T]['Update']
export type Vistas<T extends keyof SchemaPublico['Views']> = SchemaPublico['Views'][T]['Row']
export type Enums<T extends keyof SchemaPublico['Enums']> = SchemaPublico['Enums'][T]
