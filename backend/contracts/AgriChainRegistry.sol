// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {AccessControlDefaultAdminRules} from "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";

/// @notice Agricultural record registry. Records are attestations, not proof of physical truth.
/// @dev No payments, proxy upgrades or external calls. CIDs are public references.
contract AgriChainRegistry is AccessControlDefaultAdminRules {
    bytes32 public constant SUPPLIER_ROLE = keccak256("SUPPLIER_ROLE");
    bytes32 public constant FARMER_ROLE = keccak256("FARMER_ROLE");
    bytes32 public constant CERTIFIER_ROLE = keccak256("CERTIFIER_ROLE");
    bytes32 public constant TRANSPORTER_ROLE = keccak256("TRANSPORTER_ROLE");
    bytes32 public constant RETAILER_ROLE = keccak256("RETAILER_ROLE");
    uint256 public constant MAX_INPUTS = 20;
    uint256 public constant MAX_REFERENCE_BYTES = 200;

    enum Unit { Gram, Millilitre, Count }
    enum Compliance { Pending, Compliant, NonCompliant }
    enum Decision { ChangesRequested, Approved }
    enum CertificateType { Organic, QualityAssurance, OriginVerification }
    enum Custody { Registered, InTransit, Delivered, Received }

    struct Stakeholder { string profileCID; uint64 registeredAt; bool exists; }
    struct InputRecord {
        uint256 id;
        address supplier;
        address farmer;
        uint256 quantity;
        Unit unit;
        Compliance compliance;
        string metadataCID;
        uint64 createdAt;
    }
    struct Batch {
        uint256 id;
        address farmer;
        uint256[] inputIds;
        uint256 weightGrams;
        uint64 harvestTime;
        string metadataCID;
        address transporter;
        address retailer;
        Custody custody;
        uint256 latestReviewId;
        uint256 currentCertificateId;
        uint256 checkpointCount;
        uint64 createdAt;
    }
    struct Review {
        uint256 id;
        uint256 batchId;
        address certifier;
        Decision decision;
        bool originChecked;
        bool inputsChecked;
        string assessmentCID;
        uint64 createdAt;
    }
    struct Certificate {
        uint256 id;
        uint256 batchId;
        uint256 reviewId;
        address issuer;
        CertificateType certificateType;
        string evidenceCID;
        uint64 expiresAt;
        uint64 createdAt;
        bool revoked;
        string revocationReasonCID;
    }
    struct Conditions { int16 temperatureCentiC; uint16 humidityBasisPoints; }
    struct Receipt { uint256 batchId; address retailer; string outletCID; uint64 receivedAt; }

    mapping(address => Stakeholder) private _stakeholders;
    mapping(uint256 => InputRecord) private _inputs;
    mapping(uint256 => Batch) private _batches;
    mapping(uint256 => Review) private _reviews;
    mapping(uint256 => Certificate) private _certificates;
    mapping(uint256 => Receipt) private _receipts;
    uint256 public nextInputId = 1;
    uint256 public nextBatchId = 1;
    uint256 public nextReviewId = 1;
    uint256 public nextCertificateId = 1;

    error InvalidAddress();
    error InvalidRole(bytes32 role);
    error AlreadyRegistered(address wallet);
    error Unregistered(address wallet);
    error InvalidReference();
    error InvalidQuantity();
    error InvalidHarvest();
    error InvalidInputCount();
    error DuplicateInput(uint256 inputId);
    error RecordNotFound(uint256 id);
    error NotOwner();
    error WrongInputFarmer(uint256 inputId);
    error SelfCertification();
    error IncompleteReview();
    error NonCompliantInput(uint256 inputId);
    error ReviewNotApproved();
    error NotReviewAuthor();
    error InvalidExpiry();
    error NotIssuer();
    error AlreadyRevoked();
    error WrongCustody(Custody expected, Custody actual);
    error WrongAssignee();
    error MissingAssignment();
    error InvalidCertificate();
    error InvalidConditions();

    event StakeholderRegistered(address indexed wallet, bytes32 indexed role, address indexed administrator, string profileCID);
    event StakeholderProfileUpdated(address indexed wallet, address indexed administrator, string profileCID);
    event InputRecorded(uint256 indexed inputId, address indexed supplier, address indexed farmer);
    event BatchRegistered(uint256 indexed batchId, address indexed farmer, uint64 createdAt);
    event LogisticsAssigned(uint256 indexed batchId, address indexed transporter, address indexed retailer);
    event BatchReviewed(uint256 indexed batchId, uint256 indexed reviewId, address indexed certifier, Decision decision);
    event CertificateIssued(uint256 indexed batchId, uint256 indexed certificateId, address indexed issuer, uint256 reviewId);
    event CertificateRevoked(uint256 indexed batchId, uint256 indexed certificateId, address indexed issuer, string reasonCID);
    event CheckpointRecorded(uint256 indexed batchId, uint256 indexed sequence, address indexed transporter,
        Custody custody, int16 temperatureCentiC, uint16 humidityBasisPoints, string locationCID, uint64 recordedAt);
    event ReceiptConfirmed(uint256 indexed batchId, address indexed retailer, string outletCID, uint64 receivedAt);

    constructor(address initialAdmin, uint48 adminTransferDelay)
        AccessControlDefaultAdminRules(adminTransferDelay, initialAdmin) {}

    function registerStakeholder(address wallet, bytes32 role, string calldata profileCID)
        external onlyRole(DEFAULT_ADMIN_ROLE)
    {
        if (wallet == address(0)) revert InvalidAddress();
        _operationalRole(role);
        _reference(profileCID);
        if (_stakeholders[wallet].exists) revert AlreadyRegistered(wallet);
        _stakeholders[wallet] = Stakeholder(profileCID, uint64(block.timestamp), true);
        _grantRole(role, wallet);
        emit StakeholderRegistered(wallet, role, msg.sender, profileCID);
    }

    /// @dev Closes the inherited grantRole path to unregistered or unknown operational roles.
    /// Default admin transfers continue through AccessControlDefaultAdminRules.
    function grantRole(bytes32 role, address account) public override onlyRole(DEFAULT_ADMIN_ROLE) {
        _operationalRole(role);
        _registered(account);
        super.grantRole(role, account);
    }

    function updateStakeholderProfile(address wallet, string calldata profileCID)
        external onlyRole(DEFAULT_ADMIN_ROLE)
    {
        _registered(wallet);
        _reference(profileCID);
        _stakeholders[wallet].profileCID = profileCID;
        emit StakeholderProfileUpdated(wallet, msg.sender, profileCID);
    }

    function recordInput(address farmer, uint256 quantity, Unit unit, Compliance compliance, string calldata metadataCID)
        external onlyRole(SUPPLIER_ROLE) returns (uint256 id)
    {
        _registered(farmer);
        _checkRole(FARMER_ROLE, farmer);
        if (quantity == 0) revert InvalidQuantity();
        _reference(metadataCID);
        id = nextInputId++;
        _inputs[id] = InputRecord(id, msg.sender, farmer, quantity, unit, compliance, metadataCID, uint64(block.timestamp));
        emit InputRecorded(id, msg.sender, farmer);
    }

    function registerBatch(uint256[] calldata inputIds, uint256 weightGrams, uint64 harvestTime, string calldata metadataCID)
        external onlyRole(FARMER_ROLE) returns (uint256 id)
    {
        if (inputIds.length == 0 || inputIds.length > MAX_INPUTS) revert InvalidInputCount();
        if (weightGrams == 0) revert InvalidQuantity();
        if (harvestTime == 0 || harvestTime > block.timestamp) revert InvalidHarvest();
        _reference(metadataCID);
        for (uint256 i; i < inputIds.length; ++i) {
            InputRecord storage record = _input(inputIds[i]);
            if (record.farmer != msg.sender) revert WrongInputFarmer(inputIds[i]);
            for (uint256 j; j < i; ++j) {
                if (inputIds[j] == inputIds[i]) revert DuplicateInput(inputIds[i]);
            }
        }
        id = nextBatchId++;
        Batch storage batch = _batches[id];
        batch.id = id;
        batch.farmer = msg.sender;
        batch.inputIds = inputIds;
        batch.weightGrams = weightGrams;
        batch.harvestTime = harvestTime;
        batch.metadataCID = metadataCID;
        batch.createdAt = uint64(block.timestamp);
        emit BatchRegistered(id, msg.sender, batch.createdAt);
    }

    function assignLogistics(uint256 batchId, address transporter, address retailer) external onlyRole(FARMER_ROLE) {
        Batch storage batch = _batch(batchId);
        if (batch.farmer != msg.sender) revert NotOwner();
        _custody(batch, Custody.Registered);
        _registered(transporter);
        _registered(retailer);
        _checkRole(TRANSPORTER_ROLE, transporter);
        _checkRole(RETAILER_ROLE, retailer);
        batch.transporter = transporter;
        batch.retailer = retailer;
        emit LogisticsAssigned(batchId, transporter, retailer);
    }

    function reviewBatch(uint256 batchId, Decision decision, bool originChecked, bool inputsChecked, string calldata assessmentCID)
        external onlyRole(CERTIFIER_ROLE) returns (uint256 id)
    {
        Batch storage batch = _batch(batchId);
        if (batch.farmer == msg.sender) revert SelfCertification();
        _reference(assessmentCID);
        if (decision == Decision.Approved) {
            if (!originChecked || !inputsChecked) revert IncompleteReview();
            for (uint256 i; i < batch.inputIds.length; ++i) {
                uint256 inputId = batch.inputIds[i];
                if (_inputs[inputId].compliance != Compliance.Compliant) revert NonCompliantInput(inputId);
            }
        }
        id = nextReviewId++;
        _reviews[id] = Review(id, batchId, msg.sender, decision, originChecked, inputsChecked, assessmentCID, uint64(block.timestamp));
        batch.latestReviewId = id;
        emit BatchReviewed(batchId, id, msg.sender, decision);
    }

    function issueCertificate(uint256 batchId, uint256 reviewId, CertificateType certificateType, string calldata evidenceCID, uint64 expiresAt)
        external onlyRole(CERTIFIER_ROLE) returns (uint256 id)
    {
        Batch storage batch = _batch(batchId);
        if (batch.farmer == msg.sender) revert SelfCertification();
        Review storage review = _review(reviewId);
        if (review.batchId != batchId || batch.latestReviewId != reviewId || review.decision != Decision.Approved) revert ReviewNotApproved();
        if (review.certifier != msg.sender) revert NotReviewAuthor();
        if (expiresAt <= block.timestamp) revert InvalidExpiry();
        _reference(evidenceCID);
        id = nextCertificateId++;
        _certificates[id] = Certificate(id, batchId, reviewId, msg.sender, certificateType, evidenceCID, expiresAt,
            uint64(block.timestamp), false, "");
        batch.currentCertificateId = id;
        emit CertificateIssued(batchId, id, msg.sender, reviewId);
    }

    function revokeCertificate(uint256 certificateId, string calldata reasonCID) external onlyRole(CERTIFIER_ROLE) {
        Certificate storage certificate = _certificate(certificateId);
        if (certificate.issuer != msg.sender) revert NotIssuer();
        if (certificate.revoked) revert AlreadyRevoked();
        _reference(reasonCID);
        certificate.revoked = true;
        certificate.revocationReasonCID = reasonCID;
        emit CertificateRevoked(certificate.batchId, certificateId, msg.sender, reasonCID);
    }

    /// @notice True only for the selected certificate against the latest approved review.
    function isCertificateValid(uint256 certificateId) public view returns (bool) {
        Certificate storage certificate = _certificates[certificateId];
        if (certificate.id == 0 || certificate.revoked || certificate.expiresAt <= block.timestamp) return false;
        Batch storage batch = _batches[certificate.batchId];
        return batch.currentCertificateId == certificateId && batch.latestReviewId == certificate.reviewId
            && _reviews[certificate.reviewId].decision == Decision.Approved;
    }

    function collectBatch(uint256 batchId, Conditions calldata conditions, string calldata locationCID)
        external onlyRole(TRANSPORTER_ROLE)
    {
        Batch storage batch = _batch(batchId);
        _custody(batch, Custody.Registered);
        if (batch.transporter == address(0) || batch.retailer == address(0)) revert MissingAssignment();
        if (batch.transporter != msg.sender) revert WrongAssignee();
        // Both assignments must still be active when custody leaves the farmer.
        _checkRole(RETAILER_ROLE, batch.retailer);
        if (!isCertificateValid(batch.currentCertificateId)) revert InvalidCertificate();
        _checkpoint(batch, Custody.InTransit, conditions, locationCID);
    }

    function recordCheckpoint(uint256 batchId, Conditions calldata conditions, string calldata locationCID)
        external onlyRole(TRANSPORTER_ROLE)
    {
        Batch storage batch = _batch(batchId);
        _custody(batch, Custody.InTransit);
        if (batch.transporter != msg.sender) revert WrongAssignee();
        _checkpoint(batch, Custody.InTransit, conditions, locationCID);
    }

    function deliverBatch(uint256 batchId, Conditions calldata conditions, string calldata locationCID)
        external onlyRole(TRANSPORTER_ROLE)
    {
        Batch storage batch = _batch(batchId);
        _custody(batch, Custody.InTransit);
        if (batch.transporter != msg.sender) revert WrongAssignee();
        // Certification can expire in transit: preserve the physical delivery fact.
        _checkpoint(batch, Custody.Delivered, conditions, locationCID);
    }

    function confirmReceipt(uint256 batchId, string calldata outletCID) external onlyRole(RETAILER_ROLE) {
        Batch storage batch = _batch(batchId);
        _custody(batch, Custody.Delivered);
        if (batch.retailer != msg.sender) revert WrongAssignee();
        _reference(outletCID);
        batch.custody = Custody.Received;
        _receipts[batchId] = Receipt(batchId, msg.sender, outletCID, uint64(block.timestamp));
        emit ReceiptConfirmed(batchId, msg.sender, outletCID, uint64(block.timestamp));
    }

    function getStakeholder(address wallet) external view returns (Stakeholder memory) { _registered(wallet); return _stakeholders[wallet]; }
    function getInput(uint256 id) external view returns (InputRecord memory) { return _input(id); }
    function getBatch(uint256 id) external view returns (Batch memory) { return _batch(id); }
    function getReview(uint256 id) external view returns (Review memory) { return _review(id); }
    function getCertificate(uint256 id) external view returns (Certificate memory) { return _certificate(id); }
    function getReceipt(uint256 batchId) external view returns (Receipt memory) {
        if (_receipts[batchId].batchId == 0) revert RecordNotFound(batchId);
        return _receipts[batchId];
    }

    function _checkpoint(Batch storage batch, Custody next, Conditions calldata conditions, string calldata locationCID) private {
        if (conditions.temperatureCentiC < -5000 || conditions.temperatureCentiC > 8000 || conditions.humidityBasisPoints > 10000)
            revert InvalidConditions();
        _reference(locationCID);
        batch.custody = next;
        ++batch.checkpointCount;
        emit CheckpointRecorded(batch.id, batch.checkpointCount, msg.sender, next,
            conditions.temperatureCentiC, conditions.humidityBasisPoints, locationCID, uint64(block.timestamp));
    }
    function _operationalRole(bytes32 role) private pure {
        if (role != SUPPLIER_ROLE && role != FARMER_ROLE && role != CERTIFIER_ROLE && role != TRANSPORTER_ROLE && role != RETAILER_ROLE)
            revert InvalidRole(role);
    }
    function _registered(address wallet) private view {
        if (!_stakeholders[wallet].exists) revert Unregistered(wallet);
    }
    function _reference(string calldata cid) private pure {
        if (bytes(cid).length == 0 || bytes(cid).length > MAX_REFERENCE_BYTES) revert InvalidReference();
    }
    function _custody(Batch storage batch, Custody expected) private view {
        if (batch.custody != expected) revert WrongCustody(expected, batch.custody);
    }
    function _input(uint256 id) private view returns (InputRecord storage record) {
        record = _inputs[id]; if (record.id == 0) revert RecordNotFound(id);
    }
    function _batch(uint256 id) private view returns (Batch storage record) {
        record = _batches[id]; if (record.id == 0) revert RecordNotFound(id);
    }
    function _review(uint256 id) private view returns (Review storage record) {
        record = _reviews[id]; if (record.id == 0) revert RecordNotFound(id);
    }
    function _certificate(uint256 id) private view returns (Certificate storage record) {
        record = _certificates[id]; if (record.id == 0) revert RecordNotFound(id);
    }
}
