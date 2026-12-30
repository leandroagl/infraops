"""Tests del colector VMware. Correr: python -m unittest discover -s collectors/vmware"""
import unittest
from types import SimpleNamespace

from pyVmomi import vim

import vmware_health


def fake_vm(name, state=vim.VirtualMachine.PowerState.poweredOn, has_config=True):
    return SimpleNamespace(
        config=SimpleNamespace(name=name) if has_config else None,
        runtime=SimpleNamespace(powerState=state),
        guest=None,
        snapshot=None,
    )


class CollectVmsTest(unittest.TestCase):
    def test_incluye_los_nombres_de_las_vms(self):
        result = vmware_health.collect_vms([fake_vm("SQL02"), fake_vm("DC01")])
        self.assertEqual(result["names"], ["SQL02", "DC01"])

    def test_ignora_vms_sin_config(self):
        result = vmware_health.collect_vms([fake_vm("SQL02"), fake_vm("x", has_config=False)])
        self.assertEqual(result["names"], ["SQL02"])

    def test_mantiene_los_contadores(self):
        result = vmware_health.collect_vms([
            fake_vm("A"),
            fake_vm("B", vim.VirtualMachine.PowerState.poweredOff),
        ])
        self.assertEqual(result["poweredOn"], 1)
        self.assertEqual(result["poweredOff"], 1)
        self.assertEqual(result["snapshotTotal"], 0)


class ConnectErrorMessageTest(unittest.TestCase):
    def test_login_invalido_mensaje_claro_en_una_linea(self):
        err = vim.fault.InvalidLogin(msg="Cannot complete login due to an incorrect user name or password.")
        msg = vmware_health.connect_error_message("esx.cliente.com", 344, err)
        self.assertNotIn("\n", msg)
        self.assertTrue(msg.startswith("Error conectando a esx.cliente.com:344 — "))
        self.assertIn("usuario o contraseña de VMware incorrectos", msg)
        self.assertIn("Admin → Integraciones", msg)

    def test_otro_fault_usa_su_msg_en_una_linea(self):
        err = vim.fault.HostConnectFault(msg="algo\nmultilínea")
        msg = vmware_health.connect_error_message("h", 443, err)
        self.assertEqual(msg, "Error conectando a h:443 — algo multilínea")

    def test_excepcion_comun_usa_str_en_una_linea(self):
        msg = vmware_health.connect_error_message("h", 443, OSError("timed out\n  detalle"))
        self.assertEqual(msg, "Error conectando a h:443 — timed out detalle")


if __name__ == "__main__":
    unittest.main()
